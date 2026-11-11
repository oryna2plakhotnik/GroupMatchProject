"""Очищення прострочених сесій (ADR-0005, data-model.md §11; епік: позиція «Бажано»).

Прострочена сесія видаляється разом із workspaces і source_files (CASCADE) при запуску backend і періодично.
Тести БД працюють лише на TEST_DATABASE_URL.
"""
import logging
import threading
import time
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text


def _expire(db, session_id: str, expires_at: datetime | None = None) -> datetime:
    """Робить сесію простроченою (з урахуванням CHECK expires_at > last_activity_at)."""
    expires_at = expires_at or datetime.now(UTC) - timedelta(hours=1)
    with db.begin() as conn:
        conn.execute(
            text("UPDATE sessions SET last_activity_at = :la, expires_at = :ea WHERE id = CAST(:id AS uuid)"),
            {"la": expires_at - timedelta(days=7), "ea": expires_at, "id": session_id},
        )
    return expires_at


def _count(db, table: str, session_id: str) -> int:
    column = "id" if table == "sessions" else "session_id"
    with db.connect() as conn:
        return conn.execute(
            text(f"SELECT count(*) FROM {table} WHERE {column} = CAST(:id AS uuid)"), {"id": session_id}
        ).scalar_one()


def _wait_until(condition, timeout: float = 8.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.1)
    return condition()


def _delete_is_waiting_for_lock(db) -> bool:
    """Чи є в БД запит DELETE FROM sessions, що чекає на блокування (pg_stat_activity, той самий користувач БД)."""
    with db.connect() as conn:
        return (
            conn.execute(
                text(
                    "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() "
                    "AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND query LIKE 'DELETE FROM sessions%'"
                )
            ).first()
            is not None
        )


@pytest.fixture
def purge(db):
    """Виклик очищення з власною сесією SQLAlchemy, як у застосунку."""
    from app.db.session import SessionLocal
    from app.services.cleanup import purge_expired_sessions

    def run(moment: datetime | None = None) -> int:
        with SessionLocal() as session:
            return purge_expired_sessions(session, moment)

    return run


def test_expired_session_is_deleted_with_its_data(session_with_inp, db, purge):
    s = session_with_inp()
    assert _count(db, "workspaces", s.id) == 1
    assert _count(db, "source_files", s.id) == 1
    _expire(db, s.id)

    assert purge() == 1

    assert _count(db, "sessions", s.id) == 0
    assert _count(db, "workspaces", s.id) == 0
    assert _count(db, "source_files", s.id) == 0


def test_active_session_is_kept_and_only_expired_are_counted(session_with_inp, new_session, db, purge):
    active = session_with_inp()
    expired = new_session()
    _expire(db, expired.id)

    assert purge() == 1

    assert _count(db, "sessions", active.id) == 1
    assert _count(db, "workspaces", active.id) == 1
    assert _count(db, "source_files", active.id) == 1
    assert _count(db, "sessions", expired.id) == 0


def test_session_expiring_exactly_now_is_deleted_and_repeat_is_idempotent(new_session, db, purge):
    """Межа збігається з перевіркою доступу `expires_at <= now`: сесія видаляється, коли стає недоступною."""
    s = new_session()
    moment = datetime.now(UTC)
    _expire(db, s.id, expires_at=moment)

    assert purge(moment - timedelta(seconds=1)) == 0
    assert _count(db, "sessions", s.id) == 1
    assert purge(moment) == 1
    assert purge(moment) == 0


def test_deleted_session_gives_session_not_found(new_session, db, purge):
    s = new_session()
    _expire(db, s.id)
    purge()

    response = s.get("/input")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "SESSION_NOT_FOUND"


def test_session_extended_by_in_flight_request_is_not_deleted(new_session, db, purge):
    """Запит, що тримає рядок сесії й продовжує строк, виграє: очищення чекає і не видаляє продовжену сесію."""
    s = new_session()
    _expire(db, s.id)
    result: dict = {}
    cleaner = threading.Thread(target=lambda: result.update(deleted=purge()))

    with db.connect() as conn, conn.begin():
        conn.execute(text("SELECT 1 FROM sessions WHERE id = CAST(:id AS uuid) FOR UPDATE"), {"id": s.id})
        cleaner.start()
        assert _wait_until(lambda: _delete_is_waiting_for_lock(db)), "DELETE не чекає на блокування рядка сесії"
        assert cleaner.is_alive()
        conn.execute(
            text(
                "UPDATE sessions SET last_activity_at = now(), expires_at = now() + interval '7 days' "
                "WHERE id = CAST(:id AS uuid)"
            ),
            {"id": s.id},
        )

    cleaner.join(timeout=10)
    assert not cleaner.is_alive()
    assert result["deleted"] == 0
    assert _count(db, "sessions", s.id) == 1


def test_real_request_holding_session_extends_it_and_wins_over_cleanup(new_session, db, purge, monkeypatch):
    """Наскрізно через прикладний код: запит тримає блокування сесії, строк минає, очищення чекає;
    запит продовжує строк (run_read: FOR UPDATE + touch), і сесія лишається.

    Тест падає, якщо запит перестане брати блокування рядка сесії або продовжувати строк.
    """
    import app.services.sessions as sessions_service

    s = new_session()
    expires_at = datetime.now(UTC) + timedelta(seconds=1.5)
    with db.begin() as conn:
        conn.execute(
            text("UPDATE sessions SET expires_at = :ea WHERE id = CAST(:id AS uuid)"), {"ea": expires_at, "id": s.id}
        )

    entered, release = threading.Event(), threading.Event()
    original = sessions_service.load_input

    def holding_load_input(*args, **kwargs):
        result = original(*args, **kwargs)
        entered.set()
        assert release.wait(timeout=15), "тест не відпустив запит"
        return result

    monkeypatch.setattr(sessions_service, "load_input", holding_load_input)
    out: dict = {}
    request = threading.Thread(target=lambda: out.update(response=s.get("/session")))
    cleaner = threading.Thread(target=lambda: out.update(deleted=purge()))

    request.start()
    assert entered.wait(timeout=10), "запит не дійшов до читання даних"
    time.sleep(max(0.0, (expires_at - datetime.now(UTC)).total_seconds()) + 0.3)  # строк минув, запит ще тримає рядок
    cleaner.start()
    try:
        assert _wait_until(lambda: _delete_is_waiting_for_lock(db)), "очищення не чекає на блокування запиту"
    finally:
        release.set()
    request.join(timeout=10)
    cleaner.join(timeout=10)

    assert not request.is_alive()
    assert not cleaner.is_alive()
    assert out["response"].status_code == 200
    assert out["deleted"] == 0
    assert _count(db, "sessions", s.id) == 1
    with db.connect() as conn:
        extended = conn.execute(
            text("SELECT expires_at FROM sessions WHERE id = CAST(:id AS uuid)"), {"id": s.id}
        ).scalar_one()
    assert extended > datetime.now(UTC) + timedelta(days=6)


def test_log_contains_only_count_without_session_ids(new_session, db, purge, caplog):
    s = new_session()
    _expire(db, s.id)
    caplog.set_level(logging.INFO)

    purge()

    assert any("1" in record.getMessage() for record in caplog.records)
    assert s.id not in caplog.text


def test_startup_purges_expired_sessions_without_blocking_startup(new_session, db, monkeypatch):
    from app.config import settings
    from app.main import app

    s = new_session()
    _expire(db, s.id)
    monkeypatch.setattr(settings, "session_cleanup_enabled", True)

    with TestClient(app):
        assert _wait_until(lambda: _count(db, "sessions", s.id) == 0)


def test_startup_does_not_purge_when_cleanup_is_disabled(new_session, db, monkeypatch):
    from app.config import settings
    from app.main import app

    s = new_session()
    _expire(db, s.id)
    monkeypatch.setattr(settings, "session_cleanup_enabled", False)

    with TestClient(app):
        time.sleep(1.5)

    assert _count(db, "sessions", s.id) == 1


def test_background_task_purges_periodically_while_process_runs(new_session, db, monkeypatch):
    from app.config import settings
    from app.main import app

    monkeypatch.setattr(settings, "session_cleanup_enabled", True)
    monkeypatch.setattr(settings, "session_cleanup_interval_seconds", 1)

    with TestClient(app):
        s = new_session()
        _expire(db, s.id)  # прострочується вже після старту: його має прибрати фонова задача
        assert _wait_until(lambda: _count(db, "sessions", s.id) == 0)


def test_cleanup_failure_does_not_break_startup_and_logs_only_exception_type(db, monkeypatch, caplog):
    import app.services.cleanup as cleanup
    from app.config import settings
    from app.main import app

    def boom(*_args, **_kwargs):
        raise RuntimeError("secret-detail postgresql://user:password@host/db")

    monkeypatch.setattr(cleanup, "delete_expired_sessions", boom)
    monkeypatch.setattr(settings, "session_cleanup_enabled", True)
    caplog.set_level(logging.ERROR)

    with TestClient(app) as client:
        response = client.get("/api/v1/health")
        assert _wait_until(lambda: "RuntimeError" in caplog.text)

    assert response.status_code == 200
    assert "RuntimeError" in caplog.text
    assert "secret-detail" not in caplog.text
    assert "password" not in caplog.text
