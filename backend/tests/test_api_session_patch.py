"""PATCH /session — зміна лише weekCount (Епік 2, 2.5; api.md §2)."""
import uuid

import pytest
from conftest import API, if_match

LESSON = {
    "type": "PRACTICE",
    "day": 3,
    "startTime": "13:30",
    "endTime": "14:50",
    "weeks": [10, 11, 12],
    "room": None,
    "teacher": None,
}


def _period(s) -> dict:
    return s.get("/session").json()["data"]["period"]


def test_change_week_count_updates_period_and_revision(new_session):
    s = new_session("AUTUMN")
    before = s.get("/session").json()["meta"]["inputRevision"]
    r = s.patch("/session", json={"weekCount": 10})
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["period"] == {"semester": "AUTUMN", "weekCount": 10, "effectiveWeekCount": 10}
    assert data["mutation"]["changed"] is True
    assert isinstance(data["mutation"]["resultReset"], bool)
    assert r.json()["meta"]["inputRevision"] == before + 1
    assert _period(s)["weekCount"] == 10


def test_same_value_is_noop_and_keeps_revision(new_session):
    s = new_session("AUTUMN")
    revision = s.get("/session").json()["meta"]["inputRevision"]
    current = _period(s)["weekCount"]
    r = s.patch("/session", json={"weekCount": current})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["mutation"] == {"changed": False, "affectedEntityIds": [], "resultReset": False}
    assert r.json()["meta"]["inputRevision"] == revision


def test_semester_is_not_changed(new_session):
    s = new_session("SPRING")
    s.patch("/session", json={"weekCount": 8})
    assert _period(s)["semester"] == "SPRING"


def test_effective_week_count_not_below_existing_lesson_weeks(session_with_inp):
    s = session_with_inp()
    d = s.input()["disciplines"][0]
    group_id = s.post(f"/disciplines/{d['id']}/groups", json={"name": "1"}).json()["data"]["groupId"]
    assert s.post(f"/disciplines/{d['id']}/lessons", json={**LESSON, "groupIds": [group_id]}).status_code == 201
    r = s.patch("/session", json={"weekCount": 5})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["period"] == {"semester": "AUTUMN", "weekCount": 5, "effectiveWeekCount": 12}
    assert _period(s) == {"semester": "AUTUMN", "weekCount": 5, "effectiveWeekCount": 12}


@pytest.mark.parametrize("value", [0, 31, -1, "10", 10.5, True, None])
def test_invalid_week_count_is_422_and_changes_nothing(new_session, value):
    s = new_session("AUTUMN")
    revision = s.get("/session").json()["meta"]["inputRevision"]
    before = _period(s)
    r = s.patch("/session", json={"weekCount": value})
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert _period(s) == before
    assert s.get("/session").json()["meta"]["inputRevision"] == revision


def test_missing_week_count_is_422(new_session):
    s = new_session("AUTUMN")
    r = s.patch("/session", json={})
    assert r.status_code == 422
    assert any(d["path"] == "/weekCount" and d["code"] == "REQUIRED" for d in r.json()["error"]["details"])


@pytest.mark.parametrize("extra", [{"semester": "SPRING"}, {"foo": 1}])
def test_unknown_fields_are_rejected(new_session, extra):
    s = new_session("AUTUMN")
    r = s.patch("/session", json={"weekCount": 10, **extra})
    assert r.status_code == 422, r.text
    assert _period(s)["semester"] == "AUTUMN"


def test_without_if_match_is_428(new_session):
    s = new_session("AUTUMN")
    r = s.client.patch(f"{API}/session", json={"weekCount": 10}, headers={"X-Session-ID": s.id})
    assert r.status_code == 428
    assert r.json()["error"]["code"] == "PRECONDITION_REQUIRED"


def test_stale_revision_is_412(new_session):
    s = new_session("AUTUMN")
    assert s.patch("/session", json={"weekCount": 10}).status_code == 200
    r = s.client.patch(f"{API}/session", json={"weekCount": 11}, headers=s.headers(0))
    assert r.status_code == 412
    assert r.json()["error"]["code"] == "INPUT_REVISION_MISMATCH"
    assert _period(s)["weekCount"] == 10


def test_unknown_session_is_not_found(new_session):
    s = new_session("AUTUMN")
    other = {"X-Session-ID": str(uuid.uuid4()), **if_match(0)}
    r = s.client.patch(f"{API}/session", json={"weekCount": 10}, headers=other)
    assert r.status_code == 404


def test_session_isolation(new_session):
    a, b = new_session("AUTUMN"), new_session("AUTUMN")
    before = _period(b)["weekCount"]
    a.patch("/session", json={"weekCount": 7})
    assert _period(b)["weekCount"] == before
