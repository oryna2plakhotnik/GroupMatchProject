"""Виправлення за ШІ-рев'ю PR #8: ліміти запиту, обробник HTTPException, порядок перевірок, updated_at."""
import hashlib
import json
import uuid

import pytest
from conftest import API, fixture_bytes
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import text

SAMPLE = fixture_bytes("inp_sample_2025_2026.pdf")
BOUNDARY = "gm-test-boundary"
MULTIPART = {"Content-Type": f"multipart/form-data; boundary={BOUNDARY}"}


def _part(name: str, value: bytes, filename: str | None = None) -> bytes:
    disposition = f'form-data; name="{name}"' + (f'; filename="{filename}"' if filename else "")
    return f"--{BOUNDARY}\r\nContent-Disposition: {disposition}\r\n\r\n".encode() + value + b"\r\n"


def _body(parts: list[bytes]) -> bytes:
    return b"".join(parts) + f"--{BOUNDARY}--\r\n".encode()


def _manifest_body(file_contents: list[bytes]) -> bytes:
    ids = [str(uuid.uuid4()) for _ in file_contents]
    manifest = [{"clientFileId": i, "sourceType": "INP"} for i in ids]
    parts = [_part("manifest", json.dumps(manifest).encode())]
    parts += [_part(f"file_{i}", c, "a.pdf") for i, c in zip(ids, file_contents, strict=True)]
    return _body(parts)


def _chunks(data: bytes, size: int = 1024):
    for start in range(0, len(data), size):
        yield data[start : start + size]


def _error(r, status: int, code: str) -> None:
    assert r.status_code == status, r.text
    body = r.json()
    assert set(body) == {"error"}
    assert body["error"]["code"] == code


# --- Пункт 1: ліміти запиту й файлу -------------------------------------------------------------


def test_chunked_request_over_limit_is_rejected_without_content_length(new_session, monkeypatch):
    import app.api.files as api_files

    monkeypatch.setattr(api_files, "MAX_REQUEST_BYTES", 20_000)
    s = new_session()
    body = _manifest_body([b"%PDF-1.4 " + b"x" * 50_000])
    # Генератор змушує httpx передавати тіло chunked, без Content-Length.
    r = s.client.post(f"{API}/files", content=_chunks(body), headers={**MULTIPART, **s.headers(0)})
    assert "content-length" not in r.request.headers
    _error(r, 413, "PAYLOAD_TOO_LARGE")


def test_declared_content_length_over_limit_is_rejected_fast(new_session, monkeypatch):
    import app.api.files as api_files

    monkeypatch.setattr(api_files, "MAX_REQUEST_BYTES", 20_000)
    s = new_session()
    r = s.client.post(f"{API}/files", content=_manifest_body([b"x" * 50_000]), headers={**MULTIPART, **s.headers(0)})
    assert "content-length" in r.request.headers
    _error(r, 413, "PAYLOAD_TOO_LARGE")


def test_upload_file_over_file_limit_is_reported_per_file(new_session, db, monkeypatch):
    import app.services.files as svc

    monkeypatch.setattr(svc, "MAX_FILE_BYTES", 2_000)
    s = new_session()
    r = s.upload([("INP", "big.pdf", b"%PDF-1.4 " + b"x" * 10_000)])
    assert r.status_code == 200, r.text
    file = r.json()["data"]["items"][0]["file"]
    assert file["status"] == "FAILED"
    assert file["error"]["code"] == "PAYLOAD_TOO_LARGE"
    assert file["format"] == "PDF"
    assert r.json()["meta"]["inputRevision"] == 0
    with db.connect() as conn:
        digest = conn.execute(
            text("SELECT content_hash FROM source_files WHERE session_id = :i"), {"i": s.id}
        ).scalar_one()
    assert digest == hashlib.sha256(b"%PDF-1.4 " + b"x" * 10_000).hexdigest()


def test_replace_with_file_over_file_limit_is_413(new_session, monkeypatch):
    import app.services.files as svc

    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    monkeypatch.setattr(svc, "MAX_FILE_BYTES", 2_000)
    r = s.replace(failed["id"], "big.pdf", b"%PDF-1.4 " + b"x" * 10_000, expected_generation=1)
    _error(r, 413, "PAYLOAD_TOO_LARGE")
    assert s.input()["files"][0]["generation"] == 1


def test_too_many_files_in_request_is_rejected(new_session):
    s = new_session()
    r = s.client.post(f"{API}/files", content=_manifest_body([b"a"] * 11), headers={**MULTIPART, **s.headers(0)})
    _error(r, 413, "PAYLOAD_TOO_LARGE")


def test_too_many_fields_in_request_is_rejected(new_session):
    s = new_session()
    body = _body([_part(f"f{i}", b"1") for i in range(8)])
    r = s.client.post(f"{API}/files", content=body, headers={**MULTIPART, **s.headers(0)})
    _error(r, 400, "INVALID_MULTIPART")


# --- Пункт 2: обробник HTTPException --------------------------------------------------------------


@pytest.mark.parametrize(
    ("raised", "status", "code"),
    [
        (404, 404, "ROUTE_NOT_FOUND"),
        (405, 405, "METHOD_NOT_ALLOWED"),
        (413, 413, "PAYLOAD_TOO_LARGE"),
        (415, 415, "UNSUPPORTED_MEDIA_TYPE"),
        (400, 422, "VALIDATION_FAILED"),
        (401, 422, "VALIDATION_FAILED"),
        (418, 422, "VALIDATION_FAILED"),
        (503, 500, "INTERNAL_ERROR"),
    ],
)
def test_http_exception_maps_only_to_dictionary_pairs(raised, status, code):
    from app.api.errors import install_error_handlers

    app = FastAPI()
    install_error_handlers(app)

    @app.get("/boom")
    def boom():
        raise HTTPException(status_code=raised, detail="secret detail")

    r = TestClient(app).get("/boom")
    _error(r, status, code)
    assert "secret detail" not in r.text


# --- Пункт 3: порядок перевірок -------------------------------------------------------------------


def _expire(db, session_id: str) -> None:
    with db.begin() as conn:
        conn.execute(
            text(
                "UPDATE sessions SET last_activity_at = now() - interval '9 days', "
                "expires_at = now() - interval '1 day' WHERE id = :id"
            ),
            {"id": session_id},
        )


def _schedule_upload(client, session_id: str, revision: int):
    cid = str(uuid.uuid4())
    return client.post(
        f"{API}/files",
        data={"manifest": json.dumps([{"clientFileId": cid, "sourceType": "SCHEDULE"}])},
        files=[(f"file_{cid}", ("s.xlsx", b"PK", "application/octet-stream"))],
        headers={"X-Session-ID": session_id, "If-Match": f'"input-{revision}"'},
    )


def _two_inp_upload(client, session_id: str, revision: int):
    ids = [str(uuid.uuid4()), str(uuid.uuid4())]
    return client.post(
        f"{API}/files",
        data={"manifest": json.dumps([{"clientFileId": i, "sourceType": "INP"} for i in ids])},
        files=[(f"file_{i}", ("a.pdf", b"%PDF-", "application/octet-stream")) for i in ids],
        headers={"X-Session-ID": session_id, "If-Match": f'"input-{revision}"'},
    )


def test_upload_unknown_session_wins_over_form_errors(client):
    sid = str(uuid.uuid4())
    _error(_schedule_upload(client, sid, 0), 404, "SESSION_NOT_FOUND")
    _error(_two_inp_upload(client, sid, 0), 404, "SESSION_NOT_FOUND")


def test_upload_expired_session_wins_over_form_errors(new_session, db):
    s = new_session()
    _expire(db, s.id)
    _error(_schedule_upload(s.client, s.id, 0), 410, "SESSION_EXPIRED")
    _error(_two_inp_upload(s.client, s.id, 0), 410, "SESSION_EXPIRED")


def test_upload_stale_revision_wins_over_form_errors(new_session):
    s = new_session()
    _error(_schedule_upload(s.client, s.id, 5), 412, "INPUT_REVISION_MISMATCH")


def test_upload_slot_conflict_with_unknown_session_is_404(session_with_inp, client):
    s = session_with_inp()
    _error(_two_inp_upload(client, str(uuid.uuid4()), s.revision), 404, "SESSION_NOT_FOUND")


def _replace_raw(client, session_id: str, revision: int, file_id: str, generation: str):
    return client.put(
        f"{API}/files/{file_id}",
        data={"expectedGeneration": generation, "acceptDependentChangesLoss": "false"},
        files=[("file", ("a.pdf", SAMPLE, "application/octet-stream"))],
        headers={"X-Session-ID": session_id, "If-Match": f'"input-{revision}"'},
    )


def test_replace_unknown_session_wins_over_form_and_conflict(new_session, client):
    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    sid = str(uuid.uuid4())
    _error(_replace_raw(client, sid, 0, failed["id"], "99"), 404, "SESSION_NOT_FOUND")
    _error(_replace_raw(client, sid, 0, failed["id"], "not-a-number"), 404, "SESSION_NOT_FOUND")


def test_replace_expired_session_wins_over_form_and_conflict(new_session, db):
    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    _expire(db, s.id)
    _error(_replace_raw(s.client, s.id, 0, failed["id"], "99"), 410, "SESSION_EXPIRED")
    _error(_replace_raw(s.client, s.id, 0, failed["id"], "not-a-number"), 410, "SESSION_EXPIRED")


def test_replace_stale_revision_wins_over_generation_conflict(new_session):
    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    _error(_replace_raw(s.client, s.id, 7, failed["id"], "99"), 412, "INPUT_REVISION_MISMATCH")
    _error(_replace_raw(s.client, s.id, 0, failed["id"], "99"), 409, "FILE_GENERATION_CONFLICT")


# --- Пункт 4: workspaces.updated_at ---------------------------------------------------------------


def test_workspace_updated_at_changes_after_mutation(session_with_inp, db):
    s = session_with_inp()

    def updated_at():
        with db.connect() as conn:
            return conn.execute(
                text("SELECT updated_at FROM workspaces WHERE session_id = :id"), {"id": s.id}
            ).scalar_one()

    before = updated_at()
    discipline_id = s.input()["disciplines"][0]["id"]
    r = s.post(f"/disciplines/{discipline_id}/groups", json={"name": "Група 1"})
    assert r.status_code == 201, r.text
    assert updated_at() > before
