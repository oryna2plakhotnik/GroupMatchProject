"""Виправлення за ШІ-рев'ю PR #8: ліміти запиту, обробник HTTPException, порядок перевірок, updated_at."""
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
        digest = conn.execute(text("SELECT content_hash FROM source_files WHERE session_id = :i"), {"i": s.id}).scalar_one()
    import hashlib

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
