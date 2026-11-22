"""GET /analysis до першого запуску і точка входу domain (Епік 3 §5, §6.1; api.md §7).

До першого запуску рядка analysis_results немає, тому `data = null` — правдива поведінка, а не заглушка.
"""
import inspect as pyinspect
import uuid
from datetime import timedelta

import pytest
from conftest import API, etag
from sqlalchemy import text


def _expiry(db, session_id: str):
    with db.connect() as conn:
        return conn.execute(text("SELECT expires_at FROM sessions WHERE id = :id"), {"id": session_id}).scalar_one()


def _age(db, session_id: str, *, ago_days: float, left_days: float) -> None:
    with db.begin() as conn:
        conn.execute(
            text(
                "UPDATE sessions SET last_activity_at = now() - make_interval(secs => :ago), "
                "expires_at = now() + make_interval(secs => :left) WHERE id = :id"
            ),
            {"ago": ago_days * 86400, "left": left_days * 86400, "id": session_id},
        )


def test_new_session_has_no_analysis(new_session):
    s = new_session()
    r = s.get("/analysis")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["data"] is None
    assert body["meta"]["inputRevision"] == 0
    assert body["meta"]["expiresAt"]
    assert r.headers["ETag"] == etag(0)
    assert "no-store" in r.headers["Cache-Control"]


def test_session_with_data_still_has_no_analysis_before_first_run(session_with_inp):
    s = session_with_inp()
    r = s.get("/analysis")
    assert r.status_code == 200, r.text
    assert r.json()["data"] is None
    assert r.json()["meta"]["inputRevision"] == s.revision
    assert s.get("/session").json()["data"]["analysisState"] == "NOT_STARTED"


@pytest.mark.parametrize(
    ("headers", "status", "code"),
    [
        ({}, 400, "SESSION_REQUIRED"),
        ({"X-Session-ID": "not-a-uuid"}, 400, "INVALID_SESSION_ID"),
        ({"X-Session-ID": str(uuid.uuid4())}, 404, "SESSION_NOT_FOUND"),
    ],
)
def test_session_header_errors(client, headers, status, code):
    r = client.get(f"{API}/analysis", headers=headers)
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == code


def test_expired_session(new_session, db):
    s = new_session()
    _age(db, s.id, ago_days=8, left_days=-1)
    r = s.get("/analysis")
    assert r.status_code == 410
    assert r.json()["error"]["code"] == "SESSION_EXPIRED"


def test_reading_analysis_extends_session(new_session, db):
    s = new_session()
    _age(db, s.id, ago_days=2, left_days=5)
    before = _expiry(db, s.id)
    assert s.get("/analysis").status_code == 200
    assert _expiry(db, s.id) - before > timedelta(days=1, hours=23)


def test_openapi_documents_get_analysis():
    from app.main import app

    operation = app.openapi()["paths"][f"{API}/analysis"]["get"]
    schema = operation["responses"]["200"]["content"]["application/json"]["schema"]
    assert "AnalysisDTO" in str(app.openapi()["components"]["schemas"][schema["$ref"].rsplit("/", 1)[-1]])


def test_domain_entry_point_signature():
    from app.domain.analysis import analyze

    assert list(pyinspect.signature(analyze).parameters) == ["snapshot", "scope", "deadline"]


def test_domain_has_no_infrastructure_imports():
    """domain/analysis — чисті функції: без БД, сервісів і HTTP (Епік 3 §6.2)."""
    from pathlib import Path

    package = Path(__file__).resolve().parents[1] / "app" / "domain" / "analysis"
    sources = "\n".join(p.read_text(encoding="utf-8") for p in package.rglob("*.py"))
    for forbidden in ("sqlalchemy", "app.repositories", "app.services", "fastapi"):
        assert forbidden not in sources, forbidden
