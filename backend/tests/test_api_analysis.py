"""Запуск аналізу через API (Епік 3, частина 3.6; §6.6, §11.3; api.md §7, ADR-0010). Лише на `TEST_DATABASE_URL`.

Тести запуску не залежать від алгоритму: `analyze` підміняється заглушкою через `app.services.analysis.analyze`
(сервіс імпортує функцію в власний простір імен: `from app.domain.analysis import analyze`). Наскрізні тести D1, D3.1
і часткового покриття працюють із реальною `analyze` (після 3.3–3.5) і з підтвердженими даними Епіку 2.

Сесія з `weekCount = 14`, еталонний ІНП (7 дисциплін осені); зайвим дисциплінам — `NO_SCHEDULED_CLASSES`, щоб
покриття було FULL (Епік 3 §11.1). Групи й заняття — наявними `POST /disciplines/{id}/groups`, `/lessons`.
"""

import json
import uuid

import pytest
from conftest import API, fixture_bytes
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.schemas.analysis import AnalysisScope

DAYS = {"Пн": 1, "Вт": 2, "Ср": 3, "Чт": 4, "Пт": 5}


# --- підготовка даних -------------------------------------------------------------------------------


def _lesson(day: str, start: str, end: str, group_id: str | None = None, *, lecture: bool = False) -> dict:
    return {
        "type": "LECTURE" if lecture else "PRACTICE",
        "day": DAYS[day],
        "startTime": start,
        "endTime": end,
        "weeks": list(range(1, 15)),
        "room": None,
        "teacher": None,
        "groupIds": [] if lecture else [group_id],
    }


def _prepare(new_session, plan: dict[int, dict], *, unconfirmed: tuple[str, ...] = (), confirm_list: bool = True):
    """Сесія з ІНП і даними за планом: {індекс дисципліни: {"lecture": (...), "groups": {назва: (день, час)}}}.

    Решта дисциплін — `NO_SCHEDULED_CLASSES`. Групи з `unconfirmed` лишаються неперевіреними.
    Повертає (сесія, {назва групи: id}, {індекс дисципліни: id}).
    """
    s = new_session("AUTUMN", weekCount=14)
    r = s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))])
    assert r.status_code == 200, r.text
    disciplines = [d["id"] for d in s.input()["disciplines"]]
    assert len(disciplines) == 7
    groups: dict[str, str] = {}
    for index, spec in plan.items():
        discipline_id = disciplines[index]
        for name, (day, start, end) in spec["groups"].items():
            created = s.post(f"/disciplines/{discipline_id}/groups", json={"name": name})
            assert created.status_code == 201, created.text
            group_id = created.json()["data"]["groupId"]
            groups[name] = group_id
            lesson = s.post(f"/disciplines/{discipline_id}/lessons", json=_lesson(day, start, end, group_id))
            assert lesson.status_code == 201, lesson.text
        if "lecture" in spec:
            day, start, end = spec["lecture"]
            lesson = s.post(f"/disciplines/{discipline_id}/lessons", json=_lesson(day, start, end, lecture=True))
            assert lesson.status_code == 201, lesson.text
        for name in spec["groups"]:
            if name not in unconfirmed:
                confirmed = _put(s, f"/groups/{groups[name]}/confirmation", json={"confirmed": True})
                assert confirmed.status_code == 200, confirmed.text
    for index, discipline_id in enumerate(disciplines):
        if index not in plan:
            r = _put(s, f"/disciplines/{discipline_id}/attendance", json={"value": "NO_SCHEDULED_CLASSES"})
            assert r.status_code == 200, r.text
    if confirm_list:
        r = s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []})
        assert r.status_code == 200, r.text
    return s, groups, {index: disciplines[index] for index in range(7)}


D1_PLAN = {
    0: {
        "lecture": ("Пт", "10:20", "11:40"),
        "groups": {"А1": ("Пн", "08:30", "09:50"), "А2": ("Вт", "08:30", "09:50")},
    },
    1: {"groups": {"Б1": ("Ср", "08:30", "09:50"), "Б2": ("Чт", "08:30", "09:50")}},
    2: {"groups": {"Е1": ("Пт", "08:30", "09:50")}},
}
D3_1_PLAN = {
    0: {"groups": {"А1": ("Пн", "08:30", "09:50")}},
    1: {"groups": {"Б1": ("Пн", "09:00", "10:20")}},
    2: {"groups": {"В1": ("Вт", "08:30", "09:50"), "В2": ("Ср", "08:30", "09:50")}},
    3: {"groups": {"Е1": ("Чт", "08:30", "09:50")}},
}


@pytest.fixture
def d1(new_session):
    return _prepare(new_session, D1_PLAN)


@pytest.fixture
def ready(new_session):
    """Дані для запуску за підміненої `analyze`: алгоритм у цих тестах не важливий."""
    return _prepare(new_session, D1_PLAN)


def _put(s, path: str, json: dict):
    """PUT із поточною ревізією (Sess.put додає Епік 2; тут власний помічник, щоб не залежати від conftest)."""
    r = s.client.put(f"{API}{path}", json=json, headers=s.headers(s.revision))
    if r.status_code < 300:
        s.revision = r.json()["meta"]["inputRevision"]
    return r


def _run(s, scope: str = "FULL", **kwargs):
    return s.post("/analysis", json={"scope": scope}, **kwargs)


def _error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code, error
    return error


def _analysis(s) -> dict | None:
    r = s.get("/analysis")
    assert r.status_code == 200, r.text
    return r.json()["data"]


def _state(s) -> str:
    return s.get("/session").json()["data"]["analysisState"]


def _revision(s) -> int:
    return s.get("/input").json()["meta"]["inputRevision"]


def _stub_result():
    """Мінімально коректний результат ядра для тестів, що не залежать від алгоритму."""
    from app.domain.analysis.model import AnalysisResult

    return AnalysisResult(
        outcome="COMPATIBLE_SELECTION_FOUND",
        coverage="FULL",
        classification_complete=True,
        timed_out=False,
        scope=AnalysisScope(
            included_discipline_ids=[], included_group_ids=[], unaccounted_discipline_ids=[], unchecked_group_ids=[]
        ),
        overlap_overview_complete=True,
    )


@pytest.fixture
def stub_analyze(monkeypatch):
    def install(fn=None):
        monkeypatch.setattr("app.services.analysis.analyze", fn or (lambda snapshot, scope, deadline: _stub_result()))

    return install


def _insert_running(db, s, *, lease_seconds: float, run_id: str | None = None) -> str:
    run_id = run_id or str(uuid.uuid4())
    with db.begin() as conn:
        conn.execute(text("DELETE FROM analysis_results WHERE session_id = :sid"), {"sid": s.id})
        conn.execute(
            text(
                "INSERT INTO analysis_results (id, session_id, input_revision, execution_status, run_id, "
                "run_lease_until) VALUES (:id, :sid, :rev, 'RUNNING', :run, now() + make_interval(secs => :lease))"
            ),
            {"id": str(uuid.uuid4()), "sid": s.id, "rev": _revision(s), "run": run_id, "lease": lease_seconds},
        )
    return run_id


# --- Запуск: заголовки, тіло, передумови ------------------------------------------------------------


def test_run_without_if_match_is_428_and_stale_is_412(ready):
    s, _, _ = ready
    no_header = s.client.post(f"{API}/analysis", json={"scope": "FULL"}, headers={"X-Session-ID": s.id})
    _error(no_header, 428, "PRECONDITION_REQUIRED")
    _error(_run(s, revision=s.revision - 1), 412, "INPUT_REVISION_MISMATCH")
    assert _analysis(s) is None


@pytest.mark.parametrize("body", [{}, {"scope": "ALL"}, {"scope": None}, {"scope": "FULL", "extra": 1}])
def test_run_body_validation(ready, body):
    s, _, _ = ready
    _error(s.post("/analysis", json=body), 422, "VALIDATION_FAILED")
    assert _analysis(s) is None


def test_plan_list_not_confirmed(new_session):
    s, _, _ = _prepare(new_session, D1_PLAN, confirm_list=False)
    revision = _revision(s)
    _error(_run(s), 409, "PLAN_LIST_NOT_CONFIRMED")
    assert _analysis(s) is None and _revision(s) == revision


def test_input_not_ready_without_any_complete_group(new_session):
    s = new_session("AUTUMN", weekCount=14)
    s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))])
    assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200
    _error(_run(s), 409, "INPUT_NOT_READY")
    assert _analysis(s) is None


def test_full_scope_with_incomplete_data_is_input_incomplete_but_verified_subset_runs(new_session, stub_analyze):
    s, _, _ = _prepare(new_session, D1_PLAN, unconfirmed=("А2",))
    assert s.input()["readiness"] == "PARTIAL"
    _error(_run(s, "FULL"), 409, "INPUT_INCOMPLETE")
    assert _analysis(s) is None
    stub_analyze()
    assert _run(s, "VERIFIED_SUBSET").status_code == 200


def test_precondition_order_returns_first_violated(new_session, db):
    # Усе порушено одночасно: активний запуск, перелік не підтверджено, даних немає, FULL неможливий.
    s = new_session("AUTUMN", weekCount=14)
    _insert_running(db, s, lease_seconds=60)
    _error(_run(s), 409, "ANALYSIS_IN_PROGRESS")
    with db.begin() as conn:
        conn.execute(text("DELETE FROM analysis_results WHERE session_id = :sid"), {"sid": s.id})
    _error(_run(s), 409, "PLAN_LIST_NOT_CONFIRMED")
    s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))])
    _error(_run(s), 409, "PLAN_LIST_NOT_CONFIRMED")
    assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200
    _error(_run(s), 409, "INPUT_NOT_READY")


def test_failed_precondition_keeps_existing_result_untouched(ready, stub_analyze):
    s, _, _ = ready
    stub_analyze()
    first = _run(s).json()["data"]
    _error(_run(s, revision=s.revision - 1), 412, "INPUT_REVISION_MISMATCH")
    assert _analysis(s) == first


# --- Результат: збереження, перезавантаження, приватність ------------------------------------------


def test_result_survives_reload_without_recalculation(ready, stub_analyze):
    s, _, _ = ready
    calls = []

    def counting(snapshot, scope, deadline):
        calls.append(scope)
        return _stub_result()

    stub_analyze(counting)
    posted = _run(s)
    assert posted.status_code == 200, posted.text
    data = posted.json()["data"]
    assert data["executionStatus"] == "COMPLETED" and data["inputRevision"] == _revision(s)
    assert _analysis(s) == data
    assert _analysis(s) == data
    assert _state(s) == "COMPLETED"
    assert len(calls) == 1, "читання не запускає аналіз"


def test_repeated_run_overwrites_the_single_current_result(ready, stub_analyze, db):
    s, _, _ = ready
    stub_analyze()
    _run(s)
    _run(s)
    with db.connect() as conn:
        count = conn.execute(text("SELECT count(*) FROM analysis_results WHERE session_id = :sid"), {"sid": s.id})
        assert count.scalar_one() == 1


def test_public_result_has_no_internal_selection_and_no_session_secret(ready, stub_analyze):
    s, _, _ = ready
    stub_analyze()
    body = _run(s).text + s.get("/analysis").text + s.get("/session").text
    for forbidden in ("referenceSelection", "currentSelection", "exampleKind", "resultingSelection", s.id):
        assert forbidden not in body, forbidden


def test_other_session_does_not_see_the_result(ready, stub_analyze, new_session):
    a, _, _ = ready
    stub_analyze()
    assert _run(a).status_code == 200
    b = new_session("AUTUMN")
    assert _analysis(b) is None
    unknown = a.client.get(f"{API}/analysis", headers={"X-Session-ID": str(uuid.uuid4())})
    _error(unknown, 404, "SESSION_NOT_FOUND")


# --- Технічна помилка ------------------------------------------------------------------------------


def test_analyze_failure_gives_500_and_failed_state(ready, stub_analyze):
    s, _, _ = ready

    def boom(snapshot, scope, deadline):
        raise RuntimeError("тестова помилка обчислення")

    stub_analyze(boom)
    _error(_run(s), 500, "INTERNAL_ERROR")
    data = _analysis(s)
    assert data["executionStatus"] == "FAILED" and data["error"]["code"] == "INTERNAL_ERROR"
    assert data["details"] is None
    assert _state(s) == "FAILED"
    stub_analyze()
    assert _run(s).json()["data"]["executionStatus"] == "COMPLETED", "після FAILED можливий повторний запуск"


# --- Lease і гонки (ADR-0010) ----------------------------------------------------------------------


def test_active_run_rejects_a_second_one(ready, db):
    s, _, _ = ready
    run_id = _insert_running(db, s, lease_seconds=60)
    _error(_run(s), 409, "ANALYSIS_IN_PROGRESS")
    data = _analysis(s)
    assert data["executionStatus"] == "RUNNING"
    assert _state(s) == "RUNNING"
    with db.connect() as conn:
        row = conn.execute(text("SELECT run_id FROM analysis_results WHERE session_id = :sid"), {"sid": s.id})
        assert str(row.scalar_one()) == run_id, "чинний запуск не зачеплено"


def test_expired_lease_becomes_failed_on_get_analysis(ready, db):
    s, _, _ = ready
    _insert_running(db, s, lease_seconds=-5)
    r = s.get("/analysis")
    assert r.status_code == 200, "читання успішне: помилка належить записові, а не запиту"
    data = r.json()["data"]
    assert data["executionStatus"] == "FAILED" and data["error"]["code"] == "ANALYSIS_INTERRUPTED"
    assert _analysis(s)["executionStatus"] == "FAILED"


def test_expired_lease_becomes_failed_on_get_session(ready, db):
    s, _, _ = ready
    _insert_running(db, s, lease_seconds=-5)
    assert _state(s) == "FAILED"


def test_expired_lease_is_closed_by_post_and_a_new_run_starts(ready, db, stub_analyze):
    s, _, _ = ready
    stub_analyze()
    old_run = _insert_running(db, s, lease_seconds=-5)
    r = _run(s)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["executionStatus"] == "COMPLETED"
    with db.connect() as conn:
        row = conn.execute(text("SELECT run_id FROM analysis_results WHERE session_id = :sid"), {"sid": s.id})
        assert str(row.scalar_one() or "") != old_run


def test_mutation_during_run_gives_conflict_and_keeps_not_calculated(ready, stub_analyze):
    s, _, indexes = ready
    from app.main import app

    other = TestClient(app)

    def mutate_meanwhile(snapshot, scope, deadline):
        r = other.post(
            f"{API}/disciplines/{indexes[0]}/groups",
            json={"name": "Нова"},
            headers={"X-Session-ID": s.id, "If-Match": f'"input-{s.revision}"'},
        )
        assert r.status_code == 201, r.text
        return _stub_result()

    stub_analyze(mutate_meanwhile)
    _error(_run(s), 409, "INPUT_CHANGED_DURING_ANALYSIS")
    data = _analysis(s)
    assert data["executionStatus"] == "NOT_CALCULATED" and data["outcome"] == "UNDETERMINED"
    assert data["details"] is None and data["inputRevision"] == _revision(s)
    assert _state(s) == "NOT_CALCULATED"


def test_own_lease_expiry_before_completion_fails_the_run_and_writes_nothing(ready, stub_analyze, db):
    """Рішення Т1, 23.11 (Епік 3 §14.2): той самий run_id → FAILED + 500 ANALYSIS_INTERRUPTED."""
    s, _, _ = ready

    def hang_past_lease(snapshot, scope, deadline):
        with db.begin() as conn:
            conn.execute(
                text("UPDATE analysis_results SET run_lease_until = now() - interval '1 second' WHERE session_id = :s"),
                {"s": s.id},
            )
        return _stub_result()

    stub_analyze(hang_past_lease)
    _error(_run(s), 500, "ANALYSIS_INTERRUPTED")
    data = _analysis(s)
    assert data["executionStatus"] == "FAILED" and data["error"]["code"] == "ANALYSIS_INTERRUPTED"
    assert data["details"] is None, "результат старого запуску не записано"


def test_another_run_started_before_completion_gives_conflict_and_old_run_writes_nothing(ready, stub_analyze, db):
    s, _, _ = ready
    other_run = str(uuid.uuid4())

    def superseded(snapshot, scope, deadline):
        with db.begin() as conn:
            conn.execute(
                text(
                    "UPDATE analysis_results SET run_id = :run, run_lease_until = now() + interval '60 seconds' "
                    "WHERE session_id = :s"
                ),
                {"run": other_run, "s": s.id},
            )
        return _stub_result()

    stub_analyze(superseded)
    _error(_run(s), 409, "ANALYSIS_IN_PROGRESS")
    data = _analysis(s)
    assert data["executionStatus"] == "RUNNING", "чужий запуск лишився чинним"
    with db.connect() as conn:
        row = conn.execute(text("SELECT run_id FROM analysis_results WHERE session_id = :s"), {"s": s.id})
        assert str(row.scalar_one()) == other_run


# --- Актуальність результату -----------------------------------------------------------------------


def test_successful_mutation_resets_the_result_without_running_analysis(ready, stub_analyze):
    s, _, indexes = ready
    calls = []

    def counting(snapshot, scope, deadline):
        calls.append(1)
        return _stub_result()

    stub_analyze(counting)
    assert _run(s).status_code == 200
    r = s.post(f"/disciplines/{indexes[0]}/groups", json={"name": "Нова"})
    assert r.status_code == 201
    assert r.json()["data"]["mutation"]["resultReset"] is True
    data = _analysis(s)
    assert data["executionStatus"] == "NOT_CALCULATED" and data["outcome"] == "UNDETERMINED"
    assert data["details"] is None and data["calculatedAt"] is None
    assert data["inputRevision"] == _revision(s)
    assert _state(s) == "NOT_CALCULATED"
    assert len(calls) == 1, "зміна даних не запускає аналіз"
    assert _run(s, "VERIFIED_SUBSET").json()["data"]["executionStatus"] == "COMPLETED", "повторний запуск явний"


def test_noop_and_rejected_mutations_do_not_touch_the_result(ready, stub_analyze):
    s, groups, indexes = ready
    stub_analyze()
    _run(s)
    before = _analysis(s)
    noop = _put(s, f"/groups/{groups['А1']}/confirmation", json={"confirmed": True})
    assert noop.status_code == 200 and noop.json()["data"]["changed"] is False
    assert noop.json()["data"]["resultReset"] is False
    rejected = s.post(f"/disciplines/{indexes[0]}/groups", json={"name": ""})
    assert rejected.status_code == 422
    assert _analysis(s) == before
    assert _state(s) == "COMPLETED"


def test_reset_does_not_create_a_row_when_there_was_no_result(ready):
    s, _, indexes = ready
    r = s.post(f"/disciplines/{indexes[0]}/groups", json={"name": "Нова"})
    assert r.json()["data"]["mutation"]["resultReset"] is False
    assert _analysis(s) is None
    assert _state(s) == "NOT_STARTED"


# --- Наскрізні перевірки з реальною analyze (після 3.3–3.5) -----------------------------------------


def _by(items: list[dict], key: str) -> dict[str, dict]:
    return {item[key]: item for item in items}


def test_d1_end_to_end(d1):
    s, groups, indexes = d1
    r = _run(s)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert (data["executionStatus"], data["outcome"], data["coverage"]) == (
        "COMPLETED",
        "COMPATIBLE_SELECTION_FOUND",
        "FULL",
    )
    assert data["classificationComplete"] is True and data["calculatedAt"] is not None
    details = data["details"]
    disciplines = _by(details["disciplineAnalysis"], "disciplineId")
    assert disciplines[indexes[0]]["category"] == "INDEPENDENT"
    assert disciplines[indexes[1]]["category"] == "INDEPENDENT"
    assert disciplines[indexes[2]]["category"] == "ONLY_COMPATIBLE"
    assert {disciplines[indexes[i]]["classificationMode"] for i in range(3)} == {"GLOBAL"}
    compat = {g["groupId"]: g["compatibility"] for g in details["groupCategories"]}
    assert {compat[groups[n]] for n in ("А1", "А2", "Б1", "Б2", "Е1")} == {"FEASIBLE"}
    assert details["calendarOverlaps"] == [] and details["overlapOverviewComplete"] is True
    catalog = details["catalog"]
    assert len(catalog["groups"]) == 5
    assert len([lesson for lesson in catalog["lessons"] if lesson["type"] == "LECTURE"]) == 1, "лекція — один запис"
    assert len(catalog["lessons"]) == 6
    assert _analysis(s) == data


def test_d3_1_end_to_end_local_categories_and_inevitable_overlap(new_session):
    s, groups, indexes = _prepare(new_session, D3_1_PLAN)
    data = _run(s).json()["data"]
    assert (data["executionStatus"], data["outcome"], data["coverage"]) == (
        "COMPLETED",
        "NO_COMPATIBLE_SOLUTION",
        "FULL",
    )
    details = data["details"]
    disciplines = _by(details["disciplineAnalysis"], "disciplineId")
    assert disciplines[indexes[0]]["category"] == "NO_CONFLICT_FREE_GROUP"
    assert disciplines[indexes[1]]["category"] == "NO_CONFLICT_FREE_GROUP"
    assert disciplines[indexes[2]]["category"] == "INDEPENDENT"
    assert disciplines[indexes[3]]["category"] == "ONLY_COMPATIBLE"
    assert {disciplines[indexes[i]]["classificationMode"] for i in range(4)} == {"LOCAL"}
    compat = {g["groupId"]: g["compatibility"] for g in details["groupCategories"]}
    assert compat[groups["А1"]] == compat[groups["Б1"]] == "NOT_FEASIBLE"
    overlaps = details["calendarOverlaps"]
    assert len(overlaps) == 1
    overlap = overlaps[0]
    assert overlap["kind"] == "CROSS_DISCIPLINE" and overlap["isInevitable"] is True
    assert overlap["proofScope"] == "FULL_PLAN" and overlap["day"] == 1
    assert (overlap["overlapStartTime"], overlap["overlapEndTime"]) == ("09:00", "09:50")
    assert details["registrationGuide"] == []


def test_partial_coverage_end_to_end(new_session):
    """Наближення D4 без невідомих тижнів: група А2 додана, але не підтверджена."""
    s, groups, indexes = _prepare(new_session, D1_PLAN, unconfirmed=("А2",))
    data = _run(s, "VERIFIED_SUBSET").json()["data"]
    assert data["executionStatus"] == "COMPLETED" and data["coverage"] == "PARTIAL"
    assert data["classificationComplete"] is True
    details = data["details"]
    assert groups["А2"] in details["scope"]["uncheckedGroupIds"]
    compat = {g["groupId"]: g["compatibility"] for g in details["groupCategories"]}
    assert compat[groups["А2"]] == "UNCHECKED"
    assert all(d["category"] != "ONLY_COMPATIBLE" for d in details["disciplineAnalysis"])
    disciplines = _by(details["disciplineAnalysis"], "disciplineId")
    assert disciplines[indexes[2]]["qualification"] == "ONLY_VERIFIED_OPTION"
    assert any(w["code"] == "PARTIAL_DATA" for w in details["warnings"])
    assert all(o["isInevitable"] is not True for o in details["calendarOverlaps"])
    assert json.dumps(details["catalog"]["groups"]).count(groups["А2"]) >= 1, "неперевірена група лишається в каталозі"
