"""Імпорт ІНП (US-04, US-05.1 лише ІНП; епік §5.2, §9 «API: файли»; api.md §5)."""
import logging

import pytest
from conftest import API, fixture_bytes
from sqlalchemy import text

SAMPLE = fixture_bytes("inp_sample_2025_2026.pdf")


def _file_rows(db, session_id: str) -> list[dict]:
    with db.connect() as conn:
        return [
            dict(row._mapping)
            for row in conn.execute(
                text("SELECT * FROM source_files WHERE session_id = :id"), {"id": session_id}
            )
        ]


def test_upload_sample_inp(new_session, db):
    s = new_session()
    r = s.upload([("INP", "Іваненко_ІНП.pdf", SAMPLE)])
    assert r.status_code == 200, r.text
    body = r.json()
    item = body["data"]["items"][0]
    assert item["outcome"] == "CREATED"
    file = item["file"]
    assert file["sourceType"] == "INP"
    assert file["format"] == "PDF"
    assert file["status"] == "PROCESSED"
    assert file["generation"] == 1
    assert file["error"] is None
    assert file["warnings"] == []
    assert file["filename"] == "ІНП.pdf"
    assert body["data"]["inputChanged"] is True
    assert body["meta"]["inputRevision"] == 1
    assert r.headers["ETag"] == '"input-1"'

    rows = _file_rows(db, s.id)
    assert len(rows) == 1
    row = rows[0]
    assert (row["source_type"], row["slot_number"], row["status"], row["generation"]) == ("INP", 1, "PROCESSED", 1)
    assert row["payload"]["schemaVersion"] == 1
    assert len(row["payload"]["disciplines"]) == 16
    assert row["error"] is None
    assert row["filename"] == "ІНП.pdf"


def test_original_and_personal_data_are_not_stored_or_logged(new_session, db, caplog):
    s = new_session()
    with caplog.at_level(logging.DEBUG):
        r = s.upload([("INP", "Іваненко_ІНП.pdf", SAMPLE)])
    assert r.status_code == 200
    columns = set(_file_rows(db, s.id)[0])
    assert not columns & {"content", "original", "data", "blob", "file"}
    with db.connect() as conn:
        dumped = conn.execute(
            text("SELECT payload::text || filename || warnings::text FROM source_files WHERE session_id = :id"),
            {"id": s.id},
        ).scalar_one()
    for marker in ("[ПІБ СТУДЕНТА]", "[ДАТА]", "Іваненко"):
        assert marker not in dumped
        assert marker not in caplog.text
    assert s.id not in caplog.text


def test_same_file_again_is_already_present(new_session, db):
    s = new_session()
    first = s.upload([("INP", "inp.pdf", SAMPLE)]).json()["data"]["items"][0]["file"]["id"]
    r = s.upload([("INP", "inp.pdf", SAMPLE)])
    assert r.status_code == 200, r.text
    item = r.json()["data"]["items"][0]
    assert item["outcome"] == "ALREADY_PRESENT"
    assert item["existingFileId"] == first
    assert item["warning"]["code"] == "DUPLICATE_FILE"
    assert r.json()["data"]["inputChanged"] is False
    assert r.json()["meta"]["inputRevision"] == 1
    assert len(_file_rows(db, s.id)) == 1


def test_second_inp_is_rejected(new_session, db):
    s = new_session()
    s.upload([("INP", "inp.pdf", SAMPLE)])
    r = s.upload([("INP", "other.pdf", fixture_bytes("not_an_inp.pdf"))])
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "FILE_SLOT_EXISTS"
    assert len(_file_rows(db, s.id)) == 1


def test_two_inp_in_one_manifest_are_rejected(new_session, db):
    s = new_session()
    r = s.upload([("INP", "a.pdf", SAMPLE), ("INP", "b.pdf", fixture_bytes("not_an_inp.pdf"))])
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "FILE_SLOT_EXISTS"
    assert _file_rows(db, s.id) == []


@pytest.mark.parametrize(
    ("filename", "content", "code"),
    [
        ("not_an_inp.pdf", fixture_bytes("not_an_inp.pdf"), "FILE_PARSE_FAILED"),
        ("corrupted.pdf", fixture_bytes("corrupted.pdf"), "FILE_PARSE_FAILED"),
        ("scan.pdf", fixture_bytes("inp_no_text_layer.pdf"), "PDF_TEXT_LAYER_MISSING"),
        ("plan.pdf", "не PDF".encode(), "UNSUPPORTED_FILE_FORMAT"),
    ],
)
def test_failed_file_does_not_change_input(new_session, db, filename, content, code):
    s = new_session()
    r = s.upload([("INP", filename, content)])
    assert r.status_code == 200, r.text
    body = r.json()["data"]
    file = body["items"][0]["file"]
    assert file["status"] == "FAILED"
    assert file["error"]["code"] == code
    assert file["error"]["message"]
    assert body["inputChanged"] is False
    assert r.json()["meta"]["inputRevision"] == 0
    rows = _file_rows(db, s.id)
    assert len(rows) == 1 and rows[0]["status"] == "FAILED" and rows[0]["payload"] is None
    assert s.input()["disciplines"] == []


def test_replace_failed_inp(new_session):
    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    r = s.replace(failed["id"], "inp.pdf", SAMPLE, expected_generation=1)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["file"]["id"] == failed["id"]
    assert data["file"]["status"] == "PROCESSED"
    assert data["file"]["generation"] == 2
    assert data["file"]["error"] is None
    assert data["mutation"]["changed"] is True
    assert r.json()["meta"]["inputRevision"] == 1
    assert len(s.input()["disciplines"]) == 7


def test_replace_failed_with_bad_candidate_keeps_state(new_session):
    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    r = s.replace(failed["id"], "c.pdf", fixture_bytes("corrupted.pdf"), expected_generation=1)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "FILE_PARSE_FAILED"
    file = s.input()["files"][0]
    assert (file["generation"], file["status"]) == (1, "FAILED")
    assert s.get("/session").json()["meta"]["inputRevision"] == 0


def test_replace_with_wrong_generation(new_session):
    s = new_session()
    failed = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))]).json()["data"]["items"][0]["file"]
    r = s.replace(failed["id"], "inp.pdf", SAMPLE, expected_generation=5)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "FILE_GENERATION_CONFLICT"


def test_replace_processed_inp_without_dependents_applies_the_new_file(session_with_inp):
    """Епік 8, 8.4: заміна опрацьованого ІНП без залежних правок не потребує підтвердження."""
    s = session_with_inp()
    file = s.input()["files"][0]
    r = s.replace(file["id"], "inp.pdf", fixture_bytes("inp_with_attestation.pdf"), expected_generation=1)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["file"]["generation"] == 2
    stored = s.input()["files"][0]
    assert stored["generation"] == 2 and stored["status"] in ("PROCESSED", "PROCESSED_WITH_WARNINGS")


def test_replace_processed_inp_with_bad_candidate_keeps_the_current_file(session_with_inp):
    s = session_with_inp()
    file = s.input()["files"][0]
    r = s.replace(file["id"], "inp.pdf", fixture_bytes("not_an_inp.pdf"), expected_generation=1)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "FILE_PARSE_FAILED"
    stored = s.input()["files"][0]
    assert stored["status"] == "PROCESSED" and stored["generation"] == 1


def test_upload_requires_multipart(new_session):
    s = new_session()
    r = s.client.post(f"{API}/files", json=[], headers=s.headers(0))
    assert r.status_code == 415
    assert r.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"


def test_upload_with_broken_manifest(new_session):
    s = new_session()
    r = s.client.post(
        f"{API}/files",
        data={"manifest": "not json"},
        files=[("file_x", ("a.pdf", SAMPLE, "application/pdf"))],
        headers=s.headers(0),
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "INVALID_MULTIPART"
