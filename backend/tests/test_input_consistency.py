"""GET /input повертає узгоджені ревізію, ETag і дані (виправлення К.Б3)."""
from conftest import fixture_bytes


def test_get_input_revision_etag_and_data_are_consistent(new_session):
    s = new_session()
    r = s.get("/input")
    assert r.status_code == 200
    assert r.json()["meta"]["inputRevision"] == 0
    assert r.headers["ETag"] == '"input-0"'
    assert r.json()["data"]["disciplines"] == []

    assert s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))]).status_code == 200
    r = s.get("/input")
    revision = r.json()["meta"]["inputRevision"]
    assert revision == 1
    assert r.headers["ETag"] == f'"input-{revision}"'
    assert len(r.json()["data"]["disciplines"]) == 7
    assert r.json()["data"]["files"][0]["status"] == "PROCESSED"
