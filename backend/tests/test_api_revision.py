"""Ревізія входу If-Match / ETag (епік §4, §9 «API: ревізія»; api.md §1, §11)."""
from concurrent.futures import ThreadPoolExecutor

from conftest import API, etag, fixture_bytes, if_match
from fastapi.testclient import TestClient


def _discipline_id(s) -> str:
    return s.input()["disciplines"][0]["id"]


def test_mutation_without_if_match(session_with_inp):
    s = session_with_inp()
    r = s.client.post(
        f"{API}/disciplines/{_discipline_id(s)}/groups", json={"name": "1"}, headers={"X-Session-ID": s.id}
    )
    assert r.status_code == 428
    assert r.json()["error"]["code"] == "PRECONDITION_REQUIRED"


def test_upload_without_if_match(new_session):
    s = new_session()
    r = s.client.post(
        f"{API}/files",
        data={"manifest": '[{"clientFileId": "6f1c3a5e-8b1d-4c1e-9f1a-2b3c4d5e6f70", "sourceType": "INP"}]'},
        files=[("file_6f1c3a5e-8b1d-4c1e-9f1a-2b3c4d5e6f70", ("a.pdf", b"%PDF", "application/pdf"))],
        headers={"X-Session-ID": s.id},
    )
    assert r.status_code == 428


def test_stale_revision_changes_nothing(session_with_inp):
    s = session_with_inp()
    d = _discipline_id(s)
    assert s.post(f"/disciplines/{d}/groups", json={"name": "1"}).status_code == 201
    groups_before = s.input()["groups"]
    r = s.post(f"/disciplines/{d}/groups", json={"name": "2"}, revision=s.revision - 1)
    assert r.status_code == 412
    assert r.json()["error"]["code"] == "INPUT_REVISION_MISMATCH"
    assert s.input()["groups"] == groups_before


def test_successful_mutation_increments_revision_and_etag(session_with_inp):
    s = session_with_inp()
    before = s.revision
    r = s.post(f"/disciplines/{_discipline_id(s)}/groups", json={"name": "1"})
    assert r.status_code == 201
    assert r.json()["meta"]["inputRevision"] == before + 1
    assert r.headers["ETag"] == etag(before + 1)
    assert r.json()["data"]["mutation"]["changed"] is True
    assert s.get("/input").headers["ETag"] == etag(before + 1)


def test_failed_upload_keeps_revision(new_session):
    s = new_session()
    r = s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))])
    assert r.status_code == 200
    assert r.json()["meta"]["inputRevision"] == 0
    assert r.headers["ETag"] == etag(0)


def test_concurrent_mutations_with_same_revision(session_with_inp):
    """Одночасні запити з однаковою ревізією: успішний лише один."""
    from app.main import app

    s = session_with_inp()
    d = _discipline_id(s)
    revision = s.revision

    def add(name: str) -> int:
        client = TestClient(app)
        r = client.post(
            f"{API}/disciplines/{d}/groups",
            json={"name": name},
            headers={"X-Session-ID": s.id, **if_match(revision)},
        )
        return r.status_code

    with ThreadPoolExecutor(max_workers=5) as pool:
        statuses = list(pool.map(add, [f"Група {i}" for i in range(5)]))

    assert statuses.count(201) == 1, statuses
    assert statuses.count(412) == 4, statuses
    assert len(s.input()["groups"]) == 1
    assert s.get("/session").json()["meta"]["inputRevision"] == revision + 1
