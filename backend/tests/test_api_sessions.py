"""Сесія (US-02; епік §5.1, §9 «API: сесія», «API: строк»; api.md §2)."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from conftest import API, etag
from sqlalchemy import text


def _expiry(db, session_id: str) -> datetime:
    with db.connect() as conn:
        return conn.execute(
            text("SELECT expires_at FROM sessions WHERE id = :id"), {"id": session_id}
        ).scalar_one()


def _age_session(db, session_id: str, *, last_activity_days_ago: float, expires_in_days: float) -> None:
    with db.begin() as conn:
        conn.execute(
            text(
                "UPDATE sessions SET last_activity_at = now() - make_interval(secs => :ago), "
                "expires_at = now() + make_interval(secs => :left) WHERE id = :id"
            ),
            {"ago": last_activity_days_ago * 86400, "left": expires_in_days * 86400, "id": session_id},
        )


# --- POST /sessions -------------------------------------------------------------------------------


@pytest.mark.parametrize(("semester", "weeks"), [("AUTUMN", 14), ("SPRING", 15), ("SUMMER", 6)])
def test_create_session_with_standard_week_count(client, semester, weeks):
    r = client.post(f"{API}/sessions", json={"semester": semester})
    assert r.status_code == 201, r.text
    body = r.json()
    assert uuid.UUID(body["data"]["sessionId"]).version == 4
    assert body["data"]["period"] == {"semester": semester, "weekCount": weeks, "effectiveWeekCount": weeks}
    assert body["meta"]["inputRevision"] == 0
    expires = datetime.fromisoformat(body["meta"]["expiresAt"].replace("Z", "+00:00"))
    assert timedelta(days=6, hours=23) < expires - datetime.now(timezone.utc) <= timedelta(days=7, minutes=1)


def test_create_session_with_custom_week_count(client):
    r = client.post(f"{API}/sessions", json={"semester": "AUTUMN", "weekCount": 10})
    assert r.status_code == 201, r.text
    assert r.json()["data"]["period"] == {"semester": "AUTUMN", "weekCount": 10, "effectiveWeekCount": 10}


def test_create_session_creates_workspace_atomically(client, db):
    r = client.post(f"{API}/sessions", json={"semester": "SPRING"})
    sid = r.json()["data"]["sessionId"]
    with db.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM workspaces WHERE session_id = :id"), {"id": sid}).scalar() == 1


def test_each_post_creates_new_session(client):
    a = client.post(f"{API}/sessions", json={"semester": "AUTUMN"}).json()["data"]["sessionId"]
    b = client.post(f"{API}/sessions", json={"semester": "AUTUMN"}).json()["data"]["sessionId"]
    assert a != b


@pytest.mark.parametrize(
    "body",
    [
        {"semester": "AUTUMN", "weekCount": 0},
        {"semester": "AUTUMN", "weekCount": 31},
        {"semester": "WINTER"},
        {},
        {"semester": "AUTUMN", "academicYearStart": 2025},
        {"semester": "AUTUMN", "unknownField": 1},
    ],
)
def test_create_session_validation(client, body):
    r = client.post(f"{API}/sessions", json=body)
    assert r.status_code == 422, r.text
    error = r.json()["error"]
    assert error["code"] == "VALIDATION_FAILED"
    assert error["details"], "details мають вказувати проблемне поле"
    for detail in error["details"]:
        assert detail["path"].startswith("/")


# --- GET /session ---------------------------------------------------------------------------------


def test_get_session_of_new_session(new_session):
    s = new_session("SPRING")
    r = s.get("/session")
    assert r.status_code == 200, r.text
    assert r.json()["data"] == {
        "period": {"semester": "SPRING", "weekCount": 15, "effectiveWeekCount": 15},
        "planListConfirmed": False,
        "readiness": "EMPTY",
        "analysisState": "NOT_STARTED",
    }
    assert r.json()["meta"]["inputRevision"] == 0
    assert r.headers["ETag"] == etag(0)
    assert "no-store" in r.headers["Cache-Control"]


def test_secret_is_returned_only_on_creation(new_session):
    s = new_session()
    assert s.id not in s.get("/session").text
    assert s.id not in s.get("/input").text


@pytest.mark.parametrize(
    ("headers", "status", "code"),
    [
        ({}, 400, "SESSION_REQUIRED"),
        ({"X-Session-ID": "not-a-uuid"}, 400, "INVALID_SESSION_ID"),
        ({"X-Session-ID": str(uuid.uuid4())}, 404, "SESSION_NOT_FOUND"),
    ],
)
def test_session_header_errors(client, headers, status, code):
    for path in ("/session", "/input"):
        r = client.get(f"{API}{path}", headers=headers)
        assert r.status_code == status, r.text
        assert r.json()["error"]["code"] == code


def test_expired_session_is_gone(new_session, db):
    s = new_session()
    _age_session(db, s.id, last_activity_days_ago=8, expires_in_days=-1)
    for path in ("/session", "/input"):
        r = s.get(path)
        assert r.status_code == 410, r.text
        assert r.json()["error"]["code"] == "SESSION_EXPIRED"


def test_expired_session_rejects_mutation(new_session, db):
    s = new_session()
    _age_session(db, s.id, last_activity_days_ago=8, expires_in_days=-1)
    r = s.client.post(f"{API}/disciplines/{uuid.uuid4()}/groups", json={"name": "1"}, headers=s.headers(0))
    assert r.status_code == 410


# --- Ізоляція ------------------------------------------------------------------------------------


def test_other_session_does_not_see_data(session_with_inp, new_session):
    a = session_with_inp()
    b = new_session()
    a_input = a.input()
    b_input = b.input()
    assert b_input["files"] == [] and b_input["disciplines"] == []
    a_ids = {d["id"] for d in a_input["disciplines"]} | {f["id"] for f in a_input["files"]}
    assert not a_ids & {d["id"] for d in b_input["disciplines"]}


def test_other_session_cannot_modify_foreign_discipline(session_with_inp, new_session):
    a = session_with_inp()
    b = new_session()
    foreign = a.input()["disciplines"][0]["id"]
    r = b.post(f"/disciplines/{foreign}/groups", json={"name": "1"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"
    assert not any(g["disciplineId"] == foreign for g in a.input()["groups"])


def test_other_session_cannot_replace_foreign_file(new_session):
    from conftest import fixture_bytes

    a = new_session()
    a.upload([("INP", "inp.pdf", fixture_bytes("not_an_inp.pdf"))])
    file_id = a.input()["files"][0]["id"]
    b = new_session()
    r = b.replace(file_id, "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"), expected_generation=1)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"


# --- Продовження строку --------------------------------------------------------------------------


def test_successful_request_extends_expiry(new_session, db):
    s = new_session()
    _age_session(db, s.id, last_activity_days_ago=2, expires_in_days=5)
    before = _expiry(db, s.id)
    r = s.get("/session")
    assert r.status_code == 200
    after = _expiry(db, s.id)
    assert after - before > timedelta(days=1, hours=23)
    assert timedelta(days=6, hours=23) < after - datetime.now(timezone.utc) <= timedelta(days=7, minutes=1)


def test_failed_request_does_not_extend_expiry(new_session, db):
    s = new_session()
    _age_session(db, s.id, last_activity_days_ago=2, expires_in_days=5)
    before = _expiry(db, s.id)
    r = s.post(f"/disciplines/{uuid.uuid4()}/groups", json={"name": "1"})
    assert 400 <= r.status_code < 500
    r = s.post(f"/disciplines/{uuid.uuid4()}/groups", json={"name": ""})
    assert 400 <= r.status_code < 500
    assert _expiry(db, s.id) == before


def test_health_does_not_extend_expiry(new_session, db):
    s = new_session()
    _age_session(db, s.id, last_activity_days_ago=2, expires_in_days=5)
    before = _expiry(db, s.id)
    r = s.client.get(f"{API}/health", headers=s.headers())
    assert r.status_code == 200
    assert _expiry(db, s.id) == before
