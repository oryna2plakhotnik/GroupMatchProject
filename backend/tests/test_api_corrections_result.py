"""Виправлення ручних записів і поточний результат (Епік 8, §6.5; рев'ю PR #177, пп. 4 і 7).

Окремий файл: зафіксований `test_api_corrections.py` не змінюється. Аналіз підміняється, алгоритм тут не важливий.
Тести БД працюють лише на `TEST_DATABASE_URL`.
"""

import pytest

from app.schemas.analysis import AnalysisScope

PRACTICE = {
    "type": "PRACTICE",
    "day": 3,
    "startTime": "13:30",
    "endTime": "14:50",
    "weeks": list(range(1, 15)),
    "room": None,
    "teacher": None,
}
CONFIRMED = "?reason=PARSING_ERROR&confirm=true"


def _stub_result():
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
    monkeypatch.setattr("app.services.analysis.analyze", lambda snapshot, scope, deadline: _stub_result())


@pytest.fixture
def completed(session_with_inp, stub_analyze):
    """Сесія з підтвердженою ручною групою й практичним, підтвердженим переліком і завершеним аналізом."""
    s = session_with_inp()
    discipline = s.input()["disciplines"][0]
    group_id = s.post(f"/disciplines/{discipline['id']}/groups", json={"name": "1"}).json()["data"]["groupId"]
    lesson_id = s.post(
        f"/disciplines/{discipline['id']}/lessons", json={**PRACTICE, "groupIds": [group_id]}
    ).json()["data"]["lessonId"]
    assert s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True}).status_code == 200
    assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200
    run = s.post("/analysis", json={"scope": "VERIFIED_SUBSET"})
    assert run.status_code == 200, run.text
    assert run.json()["data"]["executionStatus"] == "COMPLETED"
    return s, group_id, lesson_id


def _analysis(s) -> dict:
    return s.get("/analysis").json()["data"]


def _state(s) -> str:
    return s.get("/session").json()["data"]["analysisState"]


@pytest.mark.parametrize("operation", ["patch_lesson", "patch_group", "delete_lesson", "delete_group"])
def test_effective_correction_resets_the_completed_result(completed, operation):
    s, group_id, lesson_id = completed
    if operation == "patch_lesson":
        r = s.patch(f"/lessons/{lesson_id}", json={"day": 5})
    elif operation == "patch_group":
        r = s.patch(f"/groups/{group_id}", json={"name": "Нова"})
    elif operation == "delete_lesson":
        r = s.delete(f"/lessons/{lesson_id}{CONFIRMED}")
    else:
        r = s.delete(f"/groups/{group_id}{CONFIRMED}")
    assert r.status_code == 200, r.text
    assert r.json()["data"]["resultReset"] is True
    assert _analysis(s)["executionStatus"] == "NOT_CALCULATED"
    assert _state(s) == "NOT_CALCULATED"


def test_noop_correction_keeps_the_completed_result(completed):
    s, group_id, lesson_id = completed
    for r in (
        s.patch(f"/lessons/{lesson_id}", json={"day": 3}),
        s.patch(f"/groups/{group_id}", json={"name": "1"}),
    ):
        assert r.status_code == 200, r.text
        assert r.json()["data"]["changed"] is False
        assert r.json()["data"]["resultReset"] is False
    assert _analysis(s)["executionStatus"] == "COMPLETED"


def test_rejected_correction_keeps_the_completed_result(completed):
    s, _, lesson_id = completed
    assert s.patch(f"/lessons/{lesson_id}", json={"weeks": [20]}).status_code == 422
    assert s.delete(f"/lessons/{lesson_id}").status_code == 422
    assert _analysis(s)["executionStatus"] == "COMPLETED"


def test_reordering_group_ids_is_not_a_correction(session_with_inp):
    """Рев'ю PR #177, п. 4: склад груп — множина, інший порядок не змінює дані."""
    s = session_with_inp()
    discipline = s.input()["disciplines"][0]
    groups = [
        s.post(f"/disciplines/{discipline['id']}/groups", json={"name": name}).json()["data"]["groupId"]
        for name in "12"
    ]
    lesson_id = s.post(
        f"/disciplines/{discipline['id']}/lessons", json={**PRACTICE, "groupIds": groups}
    ).json()["data"]["lessonId"]
    assert s.put(f"/groups/{groups[0]}/confirmation", json={"confirmed": True}).status_code == 200
    before = s.get("/input").json()["meta"]["inputRevision"]
    r = s.patch(f"/lessons/{lesson_id}", json={"groupIds": list(reversed(groups))})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert s.get("/input").json()["meta"]["inputRevision"] == before
    lesson = next(x for x in s.input()["lessons"] if x["id"] == lesson_id)
    assert lesson["provenance"]["manuallyEditedFields"] == []
    group = next(g for g in s.input()["groups"] if g["id"] == groups[0])
    assert group["status"] == "COMPLETE", "підтвердження не скасовано"
