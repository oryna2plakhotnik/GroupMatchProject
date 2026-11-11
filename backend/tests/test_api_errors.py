"""Єдиний формат помилок (епік §4, §9 «API: помилки»; api.md §10–§11)."""
import logging
import uuid

from conftest import API


def _assert_error_shape(r, status: int, code: str) -> dict:
    assert r.status_code == status, r.text
    body = r.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert set(error) == {"code", "message", "details"}
    assert error["code"] == code
    assert isinstance(error["message"], str) and error["message"]
    assert isinstance(error["details"], list)
    for detail in error["details"]:
        assert set(detail) == {"path", "code", "message"}
        assert detail["path"].startswith("/")
    assert "Traceback" not in r.text
    return error


def test_unknown_route(client):
    _assert_error_shape(client.get(f"{API}/no-such-route"), 404, "ROUTE_NOT_FOUND")


def test_wrong_method(client):
    _assert_error_shape(client.delete(f"{API}/sessions"), 405, "METHOD_NOT_ALLOWED")


def test_invalid_json(client):
    r = client.post(f"{API}/sessions", content=b"{not json", headers={"Content-Type": "application/json"})
    _assert_error_shape(r, 400, "INVALID_JSON")


def test_validation_error_does_not_echo_rejected_value(client):
    secret_like = "WINTER-" + uuid.uuid4().hex
    r = client.post(f"{API}/sessions", json={"semester": secret_like})
    error = _assert_error_shape(r, 422, "VALIDATION_FAILED")
    assert any(d["path"] == "/semester" for d in error["details"])
    assert secret_like not in r.text


def test_nested_validation_path_is_json_pointer(new_session):
    s = new_session()
    r = s.post(f"/disciplines/{uuid.uuid4()}/lessons", json={"type": "PRACTICE", "weeks": ["x"]})
    assert r.status_code in (404, 422)
    _assert_error_shape(r, r.status_code, r.json()["error"]["code"])


def test_session_errors_have_unified_shape(client):
    _assert_error_shape(client.get(f"{API}/session"), 400, "SESSION_REQUIRED")
    _assert_error_shape(client.get(f"{API}/session", headers={"X-Session-ID": "x"}), 400, "INVALID_SESSION_ID")


def test_session_secret_is_not_logged(new_session, caplog):
    with caplog.at_level(logging.DEBUG):
        s = new_session()
        s.get("/session")
        s.get("/input")
        s.post(f"/disciplines/{uuid.uuid4()}/groups", json={"name": "1"})
    assert s.id not in caplog.text


def test_session_secret_is_not_in_error_responses(new_session):
    s = new_session()
    r = s.post(f"/disciplines/{uuid.uuid4()}/groups", json={"name": "1"})
    assert r.status_code == 404
    assert s.id not in r.text
