"""Виправлення імпортованих записів розкладу (Епік 8, 8.2; `docs/epics/08-data-corrections.md` §5, §6, §11;
api.md §6: `PATCH`/`DELETE /groups/{id}`, `PATCH`/`DELETE /lessons/{id}`;
data-model.md §7 RecordEdit, SuppressedRecord, §8).

Дані — еталонний ІНП (весна) і розклад із `build_xlsx`: спільна лекція в понеділок, практичні груп «1» і «2» у вівторок
і середу; зіставлення дисципліни «Математична статистика» підтверджене. Правка імпортованого запису зберігається в
`recordEdits`, видалення — у `suppressedRecords`; `source_files.payload` не змінюється. Тести зафіксовано до реалізації.
Перевіряється контракт (`error.code`, `details[].code`, `path`), а не тексти повідомлень.
Потребують `TEST_DATABASE_URL`.
"""

import json

import pytest
from sqlalchemy import text
from test_api_confirmation_schedule import confirm_group, group_id, map_math, schedule_of, session_with
from test_api_corrections_result import stub_analyze  # noqa: F401  (фікстура підміни аналізу)
from test_api_mapping import MATH_STATISTICS, discipline_id, revision
from test_parser_schedule_xlsx import row

OPTIMIZATION = "Методи оптимізації та дослідження операцій"
COURSE = f"{MATH_STATISTICS}, Тестенко А.Б."
CONFIRMED = "?reason=PARSING_ERROR&confirm=true"

MONDAY, TUESDAY, WEDNESDAY = 1, 2, 3

LECTURE_ROW = row(day="Понеділок", time="10:00-11:20", course=COURSE, group="Лекція", weeks="2-11")
GROUP_1_ROW = row(day="Вівторок", time="8:30-9:50", course=COURSE, group="1", weeks="2-11")
GROUP_2_ROW = row(day="Середа", time="10:00-11:20", course=COURSE, group="2", weeks="2-11")


# --- допоміжні функції ------------------------------------------------------------------------------


def setup(new_session, *rows):
    """Сесія зі зіставленим розкладом: (сесія, GET /input)."""
    s = session_with(new_session, schedule_of(*(rows or (LECTURE_ROW, GROUP_1_ROW, GROUP_2_ROW))))
    return s, map_math(s)


def lessons_of(data: dict) -> list[dict]:
    math = discipline_id(data, MATH_STATISTICS)
    return [x for x in data["lessons"] if x["disciplineId"] == math]


def lesson_on(data: dict, day: int) -> dict:
    return next(x for x in lessons_of(data) if x["day"] == day)


def find_lesson(s, lesson_id: str) -> dict | None:
    return next((x for x in s.input()["lessons"] if x["id"] == lesson_id), None)


def find_group(s, group: str) -> dict | None:
    return next((g for g in s.input()["groups"] if g["id"] == group), None)


def stored_changes(db, s) -> dict:
    with db.connect() as conn:
        return conn.execute(text("SELECT changes FROM workspaces WHERE session_id = :id"), {"id": s.id}).scalar_one()


def stored_payload(db, s) -> str:
    with db.connect() as conn:
        payload = conn.execute(
            text("SELECT payload FROM source_files WHERE session_id = :id AND source_type = 'SCHEDULE'"), {"id": s.id}
        ).scalar_one()
    return json.dumps(payload, sort_keys=True)


def error_of(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code, error
    return error


def detail_codes(error: dict) -> set[tuple[str, str]]:
    return {(d["path"], d["code"]) for d in error.get("details", [])}


# --- PATCH /lessons/{id} ----------------------------------------------------------------------------


def test_patch_imported_lesson_stores_a_record_edit_and_keeps_the_source(new_session, db):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)
    payload_before = stored_payload(db, s)
    before = revision(s)

    r = s.patch(f"/lessons/{lesson['id']}", json={"weeks": list(range(8, 15))})

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert lesson["id"] in r.json()["data"]["affectedEntityIds"]
    assert revision(s) == before + 1
    edited = find_lesson(s, lesson["id"])
    assert edited["weeks"] == list(range(8, 15))
    assert edited["day"] == lesson["day"] and edited["startTime"] == lesson["startTime"]
    assert edited["provenance"]["manuallyEditedFields"] == ["weeks"]
    assert edited["provenance"]["addedManually"] is False
    assert edited["provenance"]["sources"] == lesson["provenance"]["sources"], "походження не втрачається"
    assert stored_payload(db, s) == payload_before, "початкові значення джерела не змінюються"
    assert stored_changes(db, s)["recordEdits"] == [
        {"recordType": "LESSON", "recordId": lesson["id"], "patch": {"weeks": list(range(8, 15))}}
    ]


def test_successive_patches_of_one_lesson_share_one_record_edit(new_session, db):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)

    assert s.patch(f"/lessons/{lesson['id']}", json={"weeks": [8, 9]}).status_code == 200
    assert s.patch(f"/lessons/{lesson['id']}", json={"day": 4}).status_code == 200

    edits = stored_changes(db, s)["recordEdits"]
    assert len(edits) == 1, "один RecordEdit на запис (епік §6.1)"
    assert edits[0]["patch"] == {"weeks": [8, 9], "day": 4}
    edited = find_lesson(s, lesson["id"])
    assert set(edited["provenance"]["manuallyEditedFields"]) == {"weeks", "day"}
    assert edited["day"] == 4 and edited["weeks"] == [8, 9]


def test_patch_with_the_same_values_is_a_noop(new_session, db):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)
    before = revision(s)

    r = s.patch(f"/lessons/{lesson['id']}", json={"day": lesson["day"], "weeks": lesson["weeks"]})

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert revision(s) == before
    assert stored_changes(db, s)["recordEdits"] == []
    assert find_lesson(s, lesson["id"])["provenance"]["manuallyEditedFields"] == []


@pytest.mark.parametrize(
    ("body", "status", "codes"),
    [
        ({"startTime": "12:00", "endTime": "11:00"}, 422, None),
        ({"weeks": [20]}, 422, {("/weeks/0", "OUT_OF_RANGE")}),
        ({"weeks": []}, 422, None),
        ({"weeks": [3, 3]}, 422, None),
        ({"day": 8}, 422, None),
        ({"room": "1-101"}, 422, None),
        ({"teacher": "Хтось"}, 422, None),
        ({"unknown": 1}, 422, None),
        ({}, 422, None),
    ],
)
def test_invalid_patch_of_imported_lesson_changes_nothing(new_session, db, body, status, codes):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)
    before = revision(s)

    r = s.patch(f"/lessons/{lesson['id']}", json=body)

    error = error_of(r, status, "VALIDATION_FAILED")
    if codes is not None:
        assert codes <= detail_codes(error)
    assert revision(s) == before
    assert stored_changes(db, s)["recordEdits"] == []
    assert find_lesson(s, lesson["id"])["weeks"] == lesson["weeks"]


def test_week_bound_counts_the_original_weeks_of_the_edited_lesson(new_session):
    """api.md §6: межа = max(weekCount, тижні інших занять, найбільший тиждень вихідного запису цього заняття)."""
    long_row = row(day="Вівторок", time="8:30-9:50", course=COURSE, group="1", weeks="1-17")
    s, data = setup(new_session, LECTURE_ROW, long_row, GROUP_2_ROW)
    long_lesson = lesson_on(data, TUESDAY)
    short_lesson = lesson_on(data, WEDNESDAY)
    assert max(long_lesson["weeks"]) == 17

    assert s.patch(f"/lessons/{long_lesson['id']}", json={"weeks": [16, 17]}).status_code == 200
    # Вихідний запис більше не дає межі 17, але її дає найбільший тиждень вихідного запису того самого заняття.
    error = error_of(s.patch(f"/lessons/{long_lesson['id']}", json={"weeks": [18]}), 422, "VALIDATION_FAILED")
    assert ("/weeks/0", "OUT_OF_RANGE") in detail_codes(error)
    assert s.patch(f"/lessons/{short_lesson['id']}", json={"weeks": [17]}).status_code == 200


def test_patch_discipline_of_imported_lecture_makes_it_required_for_the_new_discipline(new_session):
    s, data = setup(new_session)
    lecture = lesson_on(data, MONDAY)
    other = discipline_id(data, OPTIMIZATION)
    new_group = s.post(f"/disciplines/{other}/groups", json={"name": "7"}).json()["data"]["groupId"]

    r = s.patch(f"/lessons/{lecture['id']}", json={"disciplineId": other})

    assert r.status_code == 200, r.text
    moved = find_lesson(s, lecture["id"])
    assert moved["disciplineId"] == other
    assert moved["groupIds"] == [new_group], "лекція обов'язкова для всіх груп нової дисципліни"
    assert moved["provenance"]["manuallyEditedFields"] == ["disciplineId"]
    for g in s.input()["groups"]:
        if g["disciplineId"] == discipline_id(data, MATH_STATISTICS):
            assert lecture["id"] not in g["lessonIds"]


def test_patch_discipline_of_imported_practice_is_rejected(new_session, db):
    s, data = setup(new_session)
    practice = lesson_on(data, TUESDAY)
    other = discipline_id(data, OPTIMIZATION)

    error = error_of(s.patch(f"/lessons/{practice['id']}", json={"disciplineId": other}), 422, "VALIDATION_FAILED")

    assert any(code == "INVALID_REFERENCE" for _, code in detail_codes(error))
    assert stored_changes(db, s)["recordEdits"] == []


def test_imported_practice_turned_into_lecture_belongs_to_all_groups(new_session):
    """Епік §14 п. 4: помилково розпізнану спільну лекцію виправляють `{type: LECTURE, groupIds: []}`."""
    s, data = setup(new_session)
    practice = lesson_on(data, TUESDAY)
    math = discipline_id(data, MATH_STATISTICS)
    all_groups = sorted(g["id"] for g in data["groups"] if g["disciplineId"] == math)

    r = s.patch(f"/lessons/{practice['id']}", json={"type": "LECTURE", "groupIds": []})

    assert r.status_code == 200, r.text
    fixed = find_lesson(s, practice["id"])
    assert fixed["type"] == "LECTURE"
    assert sorted(fixed["groupIds"]) == all_groups
    assert set(fixed["provenance"]["manuallyEditedFields"]) == {"type", "groupIds"}


def test_patch_group_ids_of_imported_practice_to_a_group_of_another_discipline_is_rejected(new_session):
    s, data = setup(new_session)
    practice = lesson_on(data, TUESDAY)
    other = discipline_id(data, OPTIMIZATION)
    foreign_group = s.post(f"/disciplines/{other}/groups", json={"name": "9"}).json()["data"]["groupId"]

    response = s.patch(f"/lessons/{practice['id']}", json={"groupIds": [foreign_group]})
    error = error_of(response, 422, "VALIDATION_FAILED")

    assert any(code == "INVALID_REFERENCE" for _, code in detail_codes(error))


# --- PATCH /groups/{id} -----------------------------------------------------------------------------


def test_rename_imported_group_stores_a_record_edit(new_session, db):
    s, data = setup(new_session)
    group = group_id(data, "1")
    payload_before = stored_payload(db, s)
    before = revision(s)

    r = s.patch(f"/groups/{group}", json={"name": "  Група  1А "})

    assert r.status_code == 200, r.text
    assert revision(s) == before + 1
    renamed = find_group(s, group)
    assert renamed["name"] == "Група 1А", "пробіли нормалізуються як у POST /groups"
    assert renamed["provenance"]["manuallyEditedFields"] == ["name"]
    assert renamed["provenance"]["addedManually"] is False
    assert renamed["provenance"]["sources"], "джерело групи збережено"
    assert stored_payload(db, s) == payload_before
    assert stored_changes(db, s)["recordEdits"] == [
        {"recordType": "GROUP", "recordId": group, "patch": {"name": "Група 1А"}}
    ]


def test_rename_imported_group_to_an_existing_name_conflicts_and_same_name_is_a_noop(new_session, db):
    s, data = setup(new_session)
    group = group_id(data, "1")
    before = revision(s)

    error_of(s.patch(f"/groups/{group}", json={"name": "2"}), 409, "GROUP_NAME_CONFLICT")
    error_of(s.patch(f"/groups/{group}", json={"name": " 2 "}), 409, "GROUP_NAME_CONFLICT")
    noop = s.patch(f"/groups/{group}", json={"name": "1"})

    assert noop.status_code == 200 and noop.json()["data"]["changed"] is False
    assert revision(s) == before
    assert stored_changes(db, s)["recordEdits"] == []


@pytest.mark.parametrize("body", [{"name": ""}, {"name": "x" * 101}, {"name": "1", "extra": 1}, {}])
def test_invalid_rename_of_imported_group_is_rejected(new_session, body):
    s, data = setup(new_session)
    group = group_id(data, "1")

    error_of(s.patch(f"/groups/{group}", json=body), 422, "VALIDATION_FAILED")

    assert find_group(s, group)["name"] == "1"


# --- DELETE /lessons/{id} ---------------------------------------------------------------------------


def test_delete_imported_lesson_needs_confirmation(new_session, db):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)
    before = revision(s)

    error_of(s.delete(f"/lessons/{lesson['id']}"), 422, "VALIDATION_FAILED")
    error_of(s.delete(f"/lessons/{lesson['id']}?reason=PARSING_ERROR"), 409, "CORRECTION_CONFIRMATION_REQUIRED")
    error_of(s.delete(f"/lessons/{lesson['id']}?reason=OTHER&confirm=true"), 422, "VALIDATION_FAILED")

    assert find_lesson(s, lesson["id"]) is not None
    assert revision(s) == before
    assert stored_changes(db, s)["suppressedRecords"] == []


def test_delete_imported_lesson_suppresses_the_record_and_keeps_the_source(new_session, db):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)
    group = group_id(data, "1")
    payload_before = stored_payload(db, s)
    before = revision(s)

    r = s.delete(f"/lessons/{lesson['id']}{CONFIRMED}")

    assert r.status_code == 200, r.text
    assert lesson["id"] in r.json()["data"]["affectedEntityIds"]
    assert revision(s) == before + 1
    assert find_lesson(s, lesson["id"]) is None
    assert lesson["id"] not in find_group(s, group)["lessonIds"]
    assert stored_changes(db, s)["suppressedRecords"] == [
        {"recordType": "LESSON", "recordId": lesson["id"], "reason": "PARSING_ERROR"}
    ]
    assert stored_payload(db, s) == payload_before, "видалення не змінює знімок джерела"
    error_of(s.delete(f"/lessons/{lesson['id']}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")
    error_of(s.patch(f"/lessons/{lesson['id']}", json={"day": 4}), 404, "RESOURCE_NOT_FOUND")


def test_edit_of_a_deleted_imported_lesson_does_not_resurrect_it(new_session):
    s, data = setup(new_session)
    lesson = lesson_on(data, TUESDAY)
    assert s.patch(f"/lessons/{lesson['id']}", json={"day": 4}).status_code == 200

    assert s.delete(f"/lessons/{lesson['id']}{CONFIRMED}").status_code == 200

    assert find_lesson(s, lesson["id"]) is None


# --- DELETE /groups/{id} ----------------------------------------------------------------------------


def test_delete_imported_group_removes_its_practice_and_keeps_shared_lectures(new_session, db):
    s, data = setup(new_session)
    group = group_id(data, "1")
    other_group = group_id(data, "2")
    practice, lecture = lesson_on(data, TUESDAY), lesson_on(data, MONDAY)
    other_practice = lesson_on(data, WEDNESDAY)

    r = s.delete(f"/groups/{group}{CONFIRMED}")

    assert r.status_code == 200, r.text
    affected = set(r.json()["data"]["affectedEntityIds"])
    assert {group, practice["id"]} <= affected
    assert find_group(s, group) is None
    assert find_lesson(s, practice["id"]) is None, "практичне без груп видаляється разом із групою"
    assert find_lesson(s, other_practice["id"]) is not None
    assert find_lesson(s, lecture["id"])["groupIds"] == [other_group], "спільна лекція лишається"
    suppressed = stored_changes(db, s)["suppressedRecords"]
    assert {(x["recordType"], x["recordId"]) for x in suppressed} == {("GROUP", group), ("LESSON", practice["id"])}
    assert all(x["reason"] == "PARSING_ERROR" for x in suppressed)
    error_of(s.delete(f"/groups/{group}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")


def test_delete_imported_group_only_detaches_it_from_a_shared_practice(new_session):
    shared = row(day="Четвер", time="13:30-14:50", course=COURSE, group="1, 2", weeks="2-11")
    s, data = setup(new_session, LECTURE_ROW, GROUP_1_ROW, GROUP_2_ROW, shared)
    group, other_group = group_id(data, "1"), group_id(data, "2")
    shared_lesson = lesson_on(data, 4)
    assert sorted(shared_lesson["groupIds"]) == sorted([group, other_group])

    assert s.delete(f"/groups/{group}{CONFIRMED}").status_code == 200

    assert find_lesson(s, shared_lesson["id"])["groupIds"] == [other_group]


def test_delete_imported_group_needs_confirmation(new_session, db):
    s, data = setup(new_session)
    group = group_id(data, "1")

    error_of(s.delete(f"/groups/{group}?reason=PARSING_ERROR"), 409, "CORRECTION_CONFIRMATION_REQUIRED")
    error_of(s.delete(f"/groups/{group}?reason=OTHER&confirm=true"), 422, "VALIDATION_FAILED")

    assert find_group(s, group) is not None
    assert stored_changes(db, s)["suppressedRecords"] == []


# --- підтвердження груп, перелік, ізоляція, результат -----------------------------------------------


def test_time_change_of_an_imported_lesson_unconfirms_its_group_but_rename_does_not(new_session):
    s, data = setup(new_session)
    group = group_id(data, "1")
    practice = lesson_on(data, TUESDAY)
    assert confirm_group(s, group).status_code == 200
    assert find_group(s, group)["status"] == "COMPLETE"

    assert s.patch(f"/groups/{group}", json={"name": "1А"}).status_code == 200
    assert find_group(s, group)["status"] == "COMPLETE", "перейменування підтвердження не знімає"

    assert s.patch(f"/lessons/{practice['id']}", json={"startTime": "10:00", "endTime": "11:20"}).status_code == 200
    assert find_group(s, group)["status"] == "UNCHECKED_MISSING_DATA"


def test_deleting_an_imported_lesson_unconfirms_the_group_of_the_lesson(new_session):
    s, data = setup(new_session)
    group, other_group = group_id(data, "1"), group_id(data, "2")
    practice = lesson_on(data, TUESDAY)
    assert confirm_group(s, group).status_code == 200
    assert confirm_group(s, other_group).status_code == 200

    assert s.delete(f"/lessons/{practice['id']}{CONFIRMED}").status_code == 200

    assert find_group(s, group)["status"] == "UNCHECKED_MISSING_DATA"
    assert find_group(s, other_group)["status"] == "COMPLETE", "групи інших занять не зачеплено"


def test_imported_corrections_do_not_reset_the_confirmed_plan_list(new_session):
    s, data = setup(new_session)
    assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200
    assert s.input()["planListConfirmed"] is True
    practice = lesson_on(data, TUESDAY)

    assert s.patch(f"/lessons/{practice['id']}", json={"day": 4}).status_code == 200
    assert s.delete(f"/groups/{group_id(data, '2')}{CONFIRMED}").status_code == 200

    assert s.input()["planListConfirmed"] is True


def test_other_session_gets_404_for_imported_records(new_session):
    owner, data = setup(new_session)
    stranger = session_with(new_session, schedule_of(LECTURE_ROW, GROUP_1_ROW, GROUP_2_ROW))
    lesson, group = lesson_on(data, TUESDAY), group_id(data, "1")
    before = revision(owner)

    error_of(stranger.patch(f"/lessons/{lesson['id']}", json={"day": 4}), 404, "RESOURCE_NOT_FOUND")
    error_of(stranger.patch(f"/groups/{group}", json={"name": "Чужа"}), 404, "RESOURCE_NOT_FOUND")
    error_of(stranger.delete(f"/lessons/{lesson['id']}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")
    error_of(stranger.delete(f"/groups/{group}{CONFIRMED}"), 404, "RESOURCE_NOT_FOUND")

    assert find_lesson(owner, lesson["id"])["day"] == lesson["day"]
    assert find_group(owner, group) is not None
    assert revision(owner) == before


def test_record_of_an_unmapped_course_is_not_found(new_session):
    """Записи розкладу без підтвердженого зіставлення не входять в ефективний набір: виправляти нічого."""
    s = session_with(new_session, schedule_of(LECTURE_ROW, GROUP_1_ROW))
    data = s.input()
    course_ids = [c["id"] for c in data["scheduleCourses"]]
    assert course_ids
    error_of(s.patch(f"/lessons/{course_ids[0]}", json={"day": 4}), 404, "RESOURCE_NOT_FOUND")


@pytest.mark.parametrize("operation", ["patch_lesson", "patch_group", "delete_lesson", "delete_group"])
def test_imported_correction_resets_the_completed_result(new_session, stub_analyze, operation):  # noqa: F811
    s, data = setup(new_session)
    lesson, group = lesson_on(data, TUESDAY), group_id(data, "1")
    assert confirm_group(s, group).status_code == 200
    assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200
    run = s.post("/analysis", json={"scope": "VERIFIED_SUBSET"})
    assert run.status_code == 200 and run.json()["data"]["executionStatus"] == "COMPLETED", run.text

    if operation == "patch_lesson":
        r = s.patch(f"/lessons/{lesson['id']}", json={"day": 4})
    elif operation == "patch_group":
        r = s.patch(f"/groups/{group}", json={"name": "Нова"})
    elif operation == "delete_lesson":
        r = s.delete(f"/lessons/{lesson['id']}{CONFIRMED}")
    else:
        r = s.delete(f"/groups/{group}{CONFIRMED}")

    assert r.status_code == 200, r.text
    assert r.json()["data"]["resultReset"] is True
    assert s.get("/session").json()["data"]["analysisState"] == "NOT_CALCULATED"


def test_imported_noop_does_not_reset_the_result(new_session, stub_analyze):  # noqa: F811
    s, data = setup(new_session)
    group = group_id(data, "1")
    assert confirm_group(s, group).status_code == 200
    assert s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}).status_code == 200
    assert s.post("/analysis", json={"scope": "VERIFIED_SUBSET"}).status_code == 200

    r = s.patch(f"/groups/{group}", json={"name": "1"})

    assert r.status_code == 200 and r.json()["data"]["changed"] is False
    assert r.json()["data"]["resultReset"] is False
    assert s.get("/session").json()["data"]["analysisState"] != "NOT_CALCULATED"


def test_get_input_is_deterministic_after_imported_corrections(new_session):
    s, data = setup(new_session)
    practice = lesson_on(data, TUESDAY)
    assert s.patch(f"/lessons/{practice['id']}", json={"weeks": [8, 9]}).status_code == 200
    assert s.patch(f"/groups/{group_id(data, '2')}", json={"name": "2Б"}).status_code == 200

    first, second = s.get("/input").json()["data"], s.get("/input").json()["data"]

    assert first == second
