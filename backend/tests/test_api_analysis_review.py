"""Регресійні тести за рев'ю PR #176 (зауваження 1 і 2) для запуску аналізу (Епік 3, 3.6; api.md §7).

Окремий файл: зафіксований `test_api_analysis.py` не змінюється. Лише на `TEST_DATABASE_URL`.
"""

from conftest import API
from fastapi.testclient import TestClient
from sqlalchemy import text
from test_api_analysis import (  # noqa: F401 — stub_analyze використовується як фікстура
    D1_PLAN,
    _analysis,
    _error,
    _insert_running,
    _prepare,
    _run,
    _state,
    stub_analyze,
)


def test_expired_lease_closure_survives_a_rejected_precondition(new_session, db):
    """Прострочений запуск закривається й тоді, коли новий запуск відхилено передумовою (409 не відкочує закриття)."""
    s, _, _ = _prepare(new_session, D1_PLAN, confirm_list=False)
    _insert_running(db, s, lease_seconds=-5)
    _error(_run(s), 409, "PLAN_LIST_NOT_CONFIRMED")
    with db.connect() as conn:
        row = conn.execute(
            text("SELECT execution_status, error FROM analysis_results WHERE session_id = :sid"), {"sid": s.id}
        ).one()
    assert row.execution_status == "FAILED", "закриття простроченого lease не відкочено"
    assert row.error["code"] == "ANALYSIS_INTERRUPTED"
    assert _state(s) == "FAILED"


def test_technical_error_after_input_change_gives_conflict_not_500(new_session, stub_analyze):  # noqa: F811
    """Зміна входу має пріоритет (api.md §7): помилка обчислення після неї — 409, а не 500 INTERNAL_ERROR."""
    from app.main import app

    s, _, indexes = _prepare(new_session, D1_PLAN)
    other = TestClient(app)

    def mutate_then_fail(snapshot, scope, deadline):
        r = other.post(
            f"{API}/disciplines/{indexes[0]}/groups",
            json={"name": "Нова"},
            headers={"X-Session-ID": s.id, "If-Match": f'"input-{s.revision}"'},
        )
        assert r.status_code == 201, r.text
        raise RuntimeError("тестова помилка обчислення")

    stub_analyze(mutate_then_fail)
    _error(_run(s), 409, "INPUT_CHANGED_DURING_ANALYSIS")
    data = _analysis(s)
    assert data["executionStatus"] == "NOT_CALCULATED" and data["error"] is None
