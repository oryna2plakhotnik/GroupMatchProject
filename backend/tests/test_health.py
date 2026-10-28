"""Smoke-тести GET /api/v1/health: БД доступна / недоступна."""
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.api.health import get_engine
from app.main import app


class FakeEngine:
    """Імітує Engine, що успішно виконує SELECT 1."""

    def connect(self):
        class Conn:
            def __enter__(self_inner):
                return self_inner

            def __exit__(self_inner, *a):
                return False

            def execute(self_inner, *_):
                return None

        return Conn()


def test_health_ok():
    app.dependency_overrides[get_engine] = lambda: FakeEngine()
    try:
        r = TestClient(app).get("/api/v1/health")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "database": "ok"}


def test_health_db_unavailable_returns_503_without_secrets():
    bad = create_engine(
        "postgresql+psycopg://secretuser:secretpass@127.0.0.1:1/nodb",
        connect_args={"connect_timeout": 1},
    )
    app.dependency_overrides[get_engine] = lambda: bad
    try:
        r = TestClient(app).get("/api/v1/health")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 503
    body = r.json()
    assert body["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "secretpass" not in r.text and "secretuser" not in r.text and "Traceback" not in r.text


def test_health_in_openapi():
    assert "/api/v1/health" in app.openapi()["paths"]
