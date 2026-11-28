"""Виправлення ручних груп і занять (Епік 8, частини 8.0–8.1; `docs/epics/08-data-corrections.md` §5, §6, §11;
api.md §6: `PATCH`/`DELETE /groups/{id}`, `PATCH`/`DELETE /lessons/{id}`).

Дані — еталонний ІНП (7 дисциплін осіннього семестру); групи й заняття додаються наявними `POST`. Імпортовані
записи (`recordEdits`/`suppressedRecords`, частина 8.2) тут не перевіряються: до 8.2 їхні id → 404.
Набір «API: результат» не входить: 3.6 не злито на момент фіксації (`resultReset` лишається `false`).
Перевіряється лише контракт (`error.code`, `details[].code`, `path`), а не тексти повідомлень.
Тести БД працюють лише на `TEST_DATABASE_URL`.
"""

import uuid

import pytest
from conftest import API

PRACTICE = {
    "type": "PRACTICE",
    "day": 3,
    "startTime": "13:30",
    "endTime": "14:50",
    "weeks": list(range(1, 15)),
    "room": None,
    "teacher": None,
}
LECTURE = {**PRACTICE, "type": "LECTURE", "groupIds": [], "day": 1, "startTime": "10:00", "endTime": "11:20"}
CONFIRMED = "?reason=PARSING_ERROR&confirm=true"


# --- допоміжні функції ------------------------------------------------------------------------------


def _discipline(s, index: int = 0) -> dict:
    return s.input()["disciplines"][index]


def _add_group(s, discipline_id: str, name: str = "1") -> str:
    r = s.post(f"/disciplines/{discipline_id}/groups", json={"name": name})
    assert r.status_code == 201, r.text
    return r.json()["data"]["groupId"]


def _add_practice(s, discipline_id: str, group_ids, **overrides) -> str:
    ids = [group_ids] if isinstance(group_ids, str) else list(group_ids)
    r = s.post(f"/disciplines/{discipline_id}/lessons", json={**PRACTICE, "groupIds": ids, **overrides})
    assert r.status_code == 201, r.text
    return r.json()["data"]["lessonId"]


def _add_lecture(s, discipline_id: str, **overrides) -> str:
    r = s.post(f"/disciplines/{discipline_id}/lessons", json={**LECTURE, **overrides})
    assert r.status_code == 201, r.text
    return r.json()["data"]["lessonId"]


def _confirmed_group(s, discipline_id: str, name: str = "1") -> tuple[str, str]:
    """Група з практичним заняттям, підтверджена: (groupId, lessonId)."""
    group_id = _add_group(s, discipline_id, name)
    lesson_id = _add_practice(s, discipline_id, group_id)
    r = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True})
    assert r.status_code == 200, r.text
    return group_id, lesson_id


def _group(s, group_id: str) -> dict | None:
    return next((g for g in s.input()["groups"] if g["id"] == group_id), None)


def _lesson(s, lesson_id: str) -> dict | None:
    return next((x for x in s.input()["lessons"] if x["id"] == lesson_id), None)


def _revision(s) -> int:
    return s.get("/input").json()["meta"]["inputRevision"]


def _error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code, error
    return error


def _detail_codes(error: dict) -> set[tuple[str, str]]:
    return {(d["path"], d["code"]) for d in error.get("details", [])}


def _patch_group(s, group_id: str, body: dict):
    return s.patch(f"/groups/{group_id}", json=body)


def _patch_lesson(s, lesson_id: str, body: dict):
    return s.patch(f"/lessons/{lesson_id}", json=body)


# --- PATCH /groups/{id} -----------------------------------------------------------------------------


def test_rename_group_changes_name_and_revision(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"], "1")
    before = _revision(s)
    r = _patch_group(s, group_id, {"name": "  Група  2 "})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert r.json()["data"]["resultReset"] is False
    assert _revision(s) == before + 1
    group = _group(s, group_id)
    assert group["name"] == "Група 2", "пробіли нормалізуються як у POST /groups"
    assert group["provenance"]["addedManually"] is True
    assert group["provenance"]["manuallyEditedFields"] == ["name"]


def test_rename_group_to_the_same_name_is_noop(session_with_inp):
    s = session_with_inp()
    group_id = _add_group(s, _discipline(s)["id"], "1")
    before = _revision(s)
    r = _patch_group(s, group_id, {"name": " 1 "})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert _revision(s) == before


def test_rename_group_to_existing_name_conflicts_ignoring_case(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    _add_group(s, d["id"], "Алфа")
    other = _add_group(s, d["id"], "Бета")
    before = _revision(s)
    _error(_patch_group(s, other, {"name": "алфа"}), 409, "GROUP_NAME_CONFLICT")
    assert _group(s, other)["name"] == "Бета"
    assert _revision(s) == before


@pytest.mark.parametrize(
    ("body", "detail"),
    [
        ({"name": ""}, ("/name", "REQUIRED")),
        ({"name": "   "}, ("/name", "REQUIRED")),
        ({"name": "я" * 101}, ("/name", "OUT_OF_RANGE")),
        ({"name": "2", "extra": 1}, None),
        ({}, None),
        ({"name": None}, None),
    ],
)
def test_rename_group_validation_keeps_data(session_with_inp, body, detail):
    s = session_with_inp()
    group_id = _add_group(s, _discipline(s)["id"], "1")
    before = _revision(s)
    error = _error(_patch_group(s, group_id, body), 422, "VALIDATION_FAILED")
    if detail:
        assert detail in _detail_codes(error)
    assert _group(s, group_id)["name"] == "1"
    assert _revision(s) == before


def test_rename_group_with_unknown_id_is_404(session_with_inp):
    s = session_with_inp()
    _error(_patch_group(s, str(uuid.uuid4()), {"name": "2"}), 404, "RESOURCE_NOT_FOUND")


def test_patch_group_requires_if_match_and_checks_revision(session_with_inp):
    s = session_with_inp()
    group_id = _add_group(s, _discipline(s)["id"], "1")
    r = s.client.patch(f"{API}/groups/{group_id}", json={"name": "2"}, headers={"X-Session-ID": s.id})
    _error(r, 428, "PRECONDITION_REQUIRED")
    stale = _patch_group(s, group_id, {"name": "2"})  # перший запит успішний
    assert stale.status_code == 200
    _error(s.patch(f"/groups/{group_id}", json={"name": "3"}, revision=s.revision - 1), 412, "INPUT_REVISION_MISMATCH")
    assert _group(s, group_id)["name"] == "2"


# --- PATCH /lessons/{id} ----------------------------------------------------------------------------


def test_patch_weeks_marks_lesson_as_manually_edited(session_with_inp):
    """US-08, «Виправлення тижнів проведення»: тижні 1–7 → 8–14."""
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_practice(s, d["id"], group_id, weeks=list(range(1, 8)))
    before = _revision(s)
    r = _patch_lesson(s, lesson_id, {"weeks": list(range(8, 15))})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert _revision(s) == before + 1
    lesson = _lesson(s, lesson_id)
    assert lesson["weeks"] == list(range(8, 15))
    assert (lesson["type"], lesson["day"], lesson["startTime"], lesson["endTime"]) == ("PRACTICE", 3, "13:30", "14:50")
    assert lesson["provenance"]["manuallyEditedFields"] == ["weeks"]
    assert lesson["provenance"]["addedManually"] is True


def test_patch_lesson_changes_day_and_time(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    lesson_id = _add_practice(s, d["id"], _add_group(s, d["id"]))
    r = _patch_lesson(s, lesson_id, {"day": 5, "startTime": "08:30", "endTime": "09:50"})
    assert r.status_code == 200, r.text
    lesson = _lesson(s, lesson_id)
    assert (lesson["day"], lesson["startTime"], lesson["endTime"]) == (5, "08:30", "09:50")
    assert sorted(lesson["provenance"]["manuallyEditedFields"]) == ["day", "endTime", "startTime"]


def test_patch_lesson_with_same_values_is_noop(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    lesson_id = _add_practice(s, d["id"], _add_group(s, d["id"]))
    before = _revision(s)
    r = _patch_lesson(s, lesson_id, {"day": 3, "weeks": list(range(1, 15))})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert _revision(s) == before
    assert _lesson(s, lesson_id)["provenance"].get("manuallyEditedFields") in (None, [])


@pytest.mark.parametrize(
    ("body", "path", "code"),
    [
        ({"endTime": "13:00"}, "/endTime", "INCONSISTENT_VALUE"),  # перевіряється весь стан, а не лише поле
        ({"startTime": "15:00"}, "/endTime", "INCONSISTENT_VALUE"),
        ({"weeks": [20]}, "/weeks/0", "OUT_OF_RANGE"),
        ({"weeks": [1, 15]}, "/weeks/1", "OUT_OF_RANGE"),
        ({"weeks": [0]}, "/weeks/0", "OUT_OF_RANGE"),
        ({"weeks": []}, "/weeks", None),
        ({"weeks": [2, 2]}, "/weeks", None),
        ({"day": 8}, "/day", None),
        ({"day": 0}, "/day", None),
        ({"startTime": "25:00"}, "/startTime", None),
        ({"room": "А-1"}, None, None),
        ({"teacher": "Іваненко"}, None, None),
        ({"unknown": 1}, None, None),
        ({}, None, None),
    ],
)
def test_patch_lesson_validation_keeps_data(session_with_inp, body, path, code):
    s = session_with_inp()
    d = _discipline(s)
    lesson_id = _add_practice(s, d["id"], _add_group(s, d["id"]))
    before_lesson = _lesson(s, lesson_id)
    before = _revision(s)
    error = _error(_patch_lesson(s, lesson_id, body), 422, "VALIDATION_FAILED")
    if path and code:
        assert (path, code) in _detail_codes(error)
    assert _lesson(s, lesson_id) == before_lesson
    assert _revision(s) == before


def test_patch_lesson_is_applied_entirely_or_not_at_all(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    lesson_id = _add_practice(s, d["id"], _add_group(s, d["id"]))
    before_lesson = _lesson(s, lesson_id)
    before = _revision(s)
    _error(_patch_lesson(s, lesson_id, {"day": 5, "weeks": [20]}), 422, "VALIDATION_FAILED")
    assert _lesson(s, lesson_id) == before_lesson, "день не застосовано, бо тижні некоректні"
    assert _revision(s) == before


def test_patch_lesson_week_limit_uses_effective_week_count(new_session):
    from conftest import fixture_bytes

    s = new_session("AUTUMN", weekCount=10)
    s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))])
    d = _discipline(s)
    lesson_id = _add_practice(s, d["id"], _add_group(s, d["id"]), weeks=[1, 2])
    error = _error(_patch_lesson(s, lesson_id, {"weeks": [10, 11]}), 422, "VALIDATION_FAILED")
    assert ("/weeks/1", "OUT_OF_RANGE") in _detail_codes(error)
    assert _patch_lesson(s, lesson_id, {"weeks": [9, 10]}).status_code == 200


def test_patch_practice_group_ids(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    first, second = _add_group(s, d["id"], "1"), _add_group(s, d["id"], "2")
    lesson_id = _add_practice(s, d["id"], first)
    r = _patch_lesson(s, lesson_id, {"groupIds": [first, second]})
    assert r.status_code == 200, r.text
    assert sorted(_lesson(s, lesson_id)["groupIds"]) == sorted([first, second])
    assert lesson_id in _group(s, second)["lessonIds"]
    assert _lesson(s, lesson_id)["provenance"]["manuallyEditedFields"] == ["groupIds"]


def test_patch_practice_group_ids_references(session_with_inp, new_session):
    s = session_with_inp()
    d, other = _discipline(s, 0), _discipline(s, 1)
    group_id = _add_group(s, d["id"])
    foreign_discipline_group = _add_group(s, other["id"])
    lesson_id = _add_practice(s, d["id"], group_id)
    before = _revision(s)
    error = _error(_patch_lesson(s, lesson_id, {"groupIds": [foreign_discipline_group]}), 422, "VALIDATION_FAILED")
    assert ("/groupIds/0", "INVALID_REFERENCE") in _detail_codes(error)
    _error(_patch_lesson(s, lesson_id, {"groupIds": [str(uuid.uuid4())]}), 404, "RESOURCE_NOT_FOUND")
    foreign_session = session_with_inp()
    foreign_group = _add_group(foreign_session, _discipline(foreign_session)["id"])
    _error(_patch_lesson(s, lesson_id, {"groupIds": [foreign_group]}), 404, "RESOURCE_NOT_FOUND")
    _error(_patch_lesson(s, lesson_id, {"groupIds": []}), 422, "VALIDATION_FAILED")
    assert _lesson(s, lesson_id)["groupIds"] == [group_id]
    assert _revision(s) == before


def test_patch_lecture_group_ids_must_stay_empty(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lecture_id = _add_lecture(s, d["id"])
    error = _error(_patch_lesson(s, lecture_id, {"groupIds": [group_id]}), 422, "VALIDATION_FAILED")
    assert ("/groupIds", "INCONSISTENT_VALUE") in _detail_codes(error)


def test_patch_practice_to_shared_lecture(session_with_inp):
    """§14 п. 4: лекція, помилково розпізнана як практичне, виправляється `{type: LECTURE, groupIds: []}`."""
    s = session_with_inp()
    d = _discipline(s)
    first, second = _add_group(s, d["id"], "1"), _add_group(s, d["id"], "2")
    lesson_id = _add_practice(s, d["id"], first)
    assert _patch_lesson(s, lesson_id, {"type": "LECTURE", "groupIds": []}).status_code == 200
    lesson = _lesson(s, lesson_id)
    assert lesson["type"] == "LECTURE"
    assert sorted(lesson["groupIds"]) == sorted([first, second]), "лекція обов'язкова для всіх груп дисципліни"
    assert lesson_id in _group(s, second)["lessonIds"]
    assert sorted(lesson["provenance"]["manuallyEditedFields"]) == ["groupIds", "type"]


def test_patch_lecture_discipline_makes_it_shared_for_the_new_discipline(session_with_inp):
    s = session_with_inp()
    d, other = _discipline(s, 0), _discipline(s, 1)
    old_group, new_group = _add_group(s, d["id"]), _add_group(s, other["id"])
    lecture_id = _add_lecture(s, d["id"])
    assert lecture_id in _group(s, old_group)["lessonIds"]
    r = _patch_lesson(s, lecture_id, {"disciplineId": other["id"]})
    assert r.status_code == 200, r.text
    lecture = _lesson(s, lecture_id)
    assert lecture["disciplineId"] == other["id"]
    assert lecture["groupIds"] == [new_group]
    assert lecture_id in _group(s, new_group)["lessonIds"]
    assert lecture_id not in _group(s, old_group)["lessonIds"]
    assert "disciplineId" in lecture["provenance"]["manuallyEditedFields"]


def test_patch_discipline_id_is_rejected_for_practice_and_foreign_session(session_with_inp):
    s = session_with_inp()
    d, other = _discipline(s, 0), _discipline(s, 1)
    practice_id = _add_practice(s, d["id"], _add_group(s, d["id"]))
    lecture_id = _add_lecture(s, d["id"])
    before = _revision(s)
    error = _error(_patch_lesson(s, practice_id, {"disciplineId": other["id"]}), 422, "VALIDATION_FAILED")
    assert ("/disciplineId", "INVALID_REFERENCE") in _detail_codes(error)
    foreign_session = session_with_inp()
    foreign = _discipline(foreign_session)
    error = _error(_patch_lesson(s, lecture_id, {"disciplineId": foreign["id"]}), 422, "VALIDATION_FAILED")
    assert ("/disciplineId", "INVALID_REFERENCE") in _detail_codes(error)
    assert _lesson(s, practice_id)["disciplineId"] == d["id"]
    assert _lesson(s, lecture_id)["disciplineId"] == d["id"]
    assert _revision(s) == before


def test_patch_lesson_with_unknown_id_is_404(session_with_inp):
    s = session_with_inp()
    _error(_patch_lesson(s, str(uuid.uuid4()), {"day": 2}), 404, "RESOURCE_NOT_FOUND")


def test_patch_lesson_requires_if_match_and_checks_revision(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    lesson_id = _add_practice(s, d["id"], _add_group(s, d["id"]))
    r = s.client.patch(f"{API}/lessons/{lesson_id}", json={"day": 2}, headers={"X-Session-ID": s.id})
    _error(r, 428, "PRECONDITION_REQUIRED")
    assert _patch_lesson(s, lesson_id, {"day": 2}).status_code == 200
    _error(s.patch(f"/lessons/{lesson_id}", json={"day": 4}, revision=s.revision - 1), 412, "INPUT_REVISION_MISMATCH")
    assert _lesson(s, lesson_id)["day"] == 2


# --- підтвердження груп -----------------------------------------------------------------------------


def test_changing_lesson_time_unconfirms_only_affected_groups(session_with_inp):
    s = session_with_inp()
    d, other = _discipline(s, 0), _discipline(s, 1)
    group_id, lesson_id = _confirmed_group(s, d["id"])
    sibling, _ = _confirmed_group(s, d["id"], "2")
    elsewhere, _ = _confirmed_group(s, other["id"])
    assert _group(s, group_id)["status"] == "COMPLETE"
    assert _patch_lesson(s, lesson_id, {"weeks": list(range(1, 8))}).status_code == 200
    assert _group(s, group_id)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, sibling)["status"] == "COMPLETE", "інша група тієї ж дисципліни не зачеплена"
    assert _group(s, elsewhere)["status"] == "COMPLETE", "групи інших дисциплін не змінились"


def test_changing_practice_composition_unconfirms_groups_before_and_after(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    first, lesson_id = _confirmed_group(s, d["id"], "1")
    second = _add_group(s, d["id"], "2")
    _add_practice(s, d["id"], second, day=5)
    assert s.put(f"/groups/{second}/confirmation", json={"confirmed": True}).status_code == 200
    assert _patch_lesson(s, lesson_id, {"groupIds": [second]}).status_code == 200
    assert _group(s, first)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, second)["status"] == "UNCHECKED_MISSING_DATA"


def test_changing_shared_lecture_unconfirms_all_groups_of_old_and_new_discipline(session_with_inp):
    s = session_with_inp()
    d, other = _discipline(s, 0), _discipline(s, 1)
    old_group, _ = _confirmed_group(s, d["id"])
    new_group, _ = _confirmed_group(s, other["id"])
    unrelated, _ = _confirmed_group(s, _discipline(s, 2)["id"])
    lecture_id = _add_lecture(s, d["id"])
    assert _patch_lesson(s, lecture_id, {"disciplineId": other["id"]}).status_code == 200
    assert _group(s, old_group)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, new_group)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, unrelated)["status"] == "COMPLETE"


def test_renaming_group_keeps_its_confirmation(session_with_inp):
    s = session_with_inp()
    group_id, _ = _confirmed_group(s, _discipline(s)["id"])
    assert _patch_group(s, group_id, {"name": "Нова назва"}).status_code == 200
    assert _group(s, group_id)["status"] == "COMPLETE"


def test_deleting_lesson_unconfirms_its_groups(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id, lesson_id = _confirmed_group(s, d["id"])
    sibling, _ = _confirmed_group(s, d["id"], "2")
    assert s.delete(f"/lessons/{lesson_id}{CONFIRMED}").status_code == 200
    assert _group(s, group_id)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, sibling)["status"] == "COMPLETE"


def test_corrections_do_not_reset_plan_list_confirmation(session_with_inp):
    s = session_with_inp()
    disciplines = s.input()["disciplines"]
    group_id, lesson_id = _confirmed_group(s, disciplines[0]["id"])
    other, other_lesson = _confirmed_group(s, disciplines[0]["id"], "2")
    r = s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []})
    assert r.status_code == 200, r.text
    assert s.input()["planListConfirmed"] is True
    assert _patch_group(s, group_id, {"name": "Інша"}).status_code == 200
    assert _patch_lesson(s, lesson_id, {"day": 2}).status_code == 200
    assert s.delete(f"/lessons/{other_lesson}{CONFIRMED}").status_code == 200
    assert s.delete(f"/groups/{other}{CONFIRMED}").status_code == 200
    assert s.input()["planListConfirmed"] is True


# --- DELETE /groups/{id}, DELETE /lessons/{id} ------------------------------------------------------


@pytest.mark.parametrize("kind", ["group", "lesson"])
def test_delete_without_confirmation_is_conflict_and_keeps_data(session_with_inp, kind):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_practice(s, d["id"], group_id)
    path = f"/groups/{group_id}" if kind == "group" else f"/lessons/{lesson_id}"
    before = _revision(s)
    for query in ("?reason=PARSING_ERROR", "?reason=PARSING_ERROR&confirm=false"):
        _error(s.delete(path + query), 409, "CORRECTION_CONFIRMATION_REQUIRED")
    assert _group(s, group_id) is not None and _lesson(s, lesson_id) is not None
    assert _revision(s) == before


@pytest.mark.parametrize("kind", ["group", "lesson"])
def test_delete_with_other_reason_is_validation_error(session_with_inp, kind):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_practice(s, d["id"], group_id)
    path = f"/groups/{group_id}" if kind == "group" else f"/lessons/{lesson_id}"
    before = _revision(s)
    for query in ("?reason=UNAVAILABLE&confirm=true", "?confirm=true"):
        _error(s.delete(path + query), 422, "VALIDATION_FAILED")
    assert _group(s, group_id) is not None and _lesson(s, lesson_id) is not None
    assert _revision(s) == before


def test_delete_lesson_removes_it_and_repeat_is_404(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_practice(s, d["id"], group_id)
    before = _revision(s)
    r = s.delete(f"/lessons/{lesson_id}{CONFIRMED}")
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert r.json()["data"]["resultReset"] is False
    assert _revision(s) == before + 1
    assert _lesson(s, lesson_id) is None
    assert _group(s, group_id)["lessonIds"] == []
    _error(s.delete(f"/lessons/{lesson_id}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")


def test_delete_group_removes_it_and_keeps_shared_lectures(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    keep = _add_group(s, d["id"], "2")
    lecture_id = _add_lecture(s, d["id"])
    own_practice = _add_practice(s, d["id"], group_id)
    shared_practice = _add_practice(s, d["id"], [group_id, keep], day=5)
    before = _revision(s)
    r = s.delete(f"/groups/{group_id}{CONFIRMED}")
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["changed"] is True
    assert {group_id, own_practice} <= set(data["affectedEntityIds"]), "наслідки перелічено в affectedEntityIds"
    assert _revision(s) == before + 1
    assert _group(s, group_id) is None
    assert _lesson(s, lecture_id) is not None, "спільні лекції не видаляються"
    assert _lesson(s, own_practice) is None, "практичне без груп видаляється разом із групою (§14 п. 2)"
    assert _lesson(s, shared_practice)["groupIds"] == [keep], "практичне з іншими групами лише втрачає цю групу"
    assert _group(s, keep) is not None
    _error(s.delete(f"/groups/{group_id}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")


def test_delete_confirmed_group_leaves_other_confirmations(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id, _ = _confirmed_group(s, d["id"])
    keep, _ = _confirmed_group(s, d["id"], "2")
    assert s.delete(f"/groups/{group_id}{CONFIRMED}").status_code == 200
    assert _group(s, group_id) is None
    assert _group(s, keep)["status"] == "COMPLETE"


def test_deleted_records_are_absent_from_input_and_calendar(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_practice(s, d["id"], group_id)
    assert s.delete(f"/groups/{group_id}{CONFIRMED}").status_code == 200
    data = s.input()
    assert all(g["id"] != group_id for g in data["groups"])
    assert all(x["id"] != lesson_id for x in data["lessons"])
    assert all(i.get("groupId") != group_id and i.get("recordId") != lesson_id for i in data["issues"])


def test_delete_with_unknown_id_is_404(session_with_inp):
    s = session_with_inp()
    _error(s.delete(f"/groups/{uuid.uuid4()}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")
    _error(s.delete(f"/lessons/{uuid.uuid4()}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")


def test_delete_requires_if_match_and_checks_revision(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_practice(s, d["id"], group_id)
    headers = {"X-Session-ID": s.id}
    _error(s.client.delete(f"{API}/lessons/{lesson_id}{CONFIRMED}", headers=headers), 428, "PRECONDITION_REQUIRED")
    _error(s.client.delete(f"{API}/groups/{group_id}{CONFIRMED}", headers=headers), 428, "PRECONDITION_REQUIRED")
    _error(s.delete(f"/lessons/{lesson_id}{CONFIRMED}", revision=s.revision - 1), 412, "INPUT_REVISION_MISMATCH")
    assert _lesson(s, lesson_id) is not None and _group(s, group_id) is not None


# --- дисципліна ІНП ---------------------------------------------------------------------------------


def test_discipline_cannot_be_deleted(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    r = s.client.delete(f"{API}/disciplines/{d['id']}{CONFIRMED}", headers=s.headers(s.revision))
    assert r.status_code in (404, 405), r.text
    assert any(x["id"] == d["id"] for x in s.input()["disciplines"])


# --- ізоляція сесій ---------------------------------------------------------------------------------


def test_other_session_gets_404_for_all_four_operations(session_with_inp):
    owner, stranger = session_with_inp(), session_with_inp()
    d = _discipline(owner)
    group_id = _add_group(owner, d["id"])
    lesson_id = _add_practice(owner, d["id"], group_id)
    before = _revision(owner)
    _error(_patch_group(stranger, group_id, {"name": "Чужа"}), 404, "RESOURCE_NOT_FOUND")
    _error(_patch_lesson(stranger, lesson_id, {"day": 2}), 404, "RESOURCE_NOT_FOUND")
    _error(stranger.delete(f"/lessons/{lesson_id}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")
    _error(stranger.delete(f"/groups/{group_id}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")
    assert _group(owner, group_id)["name"] == "1"
    assert _lesson(owner, lesson_id)["day"] == 3
    assert _revision(owner) == before
