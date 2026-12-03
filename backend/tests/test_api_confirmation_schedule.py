"""`PUT /groups/{id}/confirmation` для імпортованих груп (Епік 4, 4.3, #92; api.md §6; епік 4 §6.4, §11).

Тести зафіксовано до реалізації. Потребують тестової БД (`TEST_DATABASE_URL`). Еталонний ІНП і розклади, зібрані
з `build_xlsx`/`row`; сесії весняні. Підтвердження групи — операція Епіку 2 (`services/confirmation.py`);
тут перевіряються лише перевірки імпортованих груп, які додає Епік 4: невиконана перевірка — 409
`GROUP_INCOMPLETE`, ревізія не змінюється.

Накладка всередині групи прогалиною не є (api.md §6) і тут не перевіряється.
"""

from conftest import API, fixture_bytes
from test_api_files_schedule import items
from test_api_mapping import MATH_STATISTICS, assert_error, discipline_id, revision
from test_parser_schedule_xlsx import build_xlsx, row

INP = fixture_bytes("inp_sample_2025_2026.pdf")
COURSE = f"{MATH_STATISTICS}, Тестенко А.Б."


def schedule_of(*rows) -> bytes:
    return build_xlsx(list(rows))


def session_with(new_session, *schedules: bytes):
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    for index, data in enumerate(schedules):
        items(s.upload([("SCHEDULE", f"s{index}.xlsx", data)]))
    return s


def map_math(s) -> dict:
    """Підтверджує зіставлення дисципліни «Математична статистика» з усіма її курсами й повертає `GET /input`."""
    data = s.input()
    course_ids = [c["id"] for c in data["scheduleCourses"] if c["name"] == MATH_STATISTICS]
    assert course_ids, "у розкладі є курс дисципліни"
    r = s.put(f"/disciplines/{discipline_id(data, MATH_STATISTICS)}/mapping", json={"courseRecordIds": course_ids})
    assert r.status_code == 200, r.text
    return s.input()


def group_id(data: dict, name: str) -> str:
    discipline = discipline_id(data, MATH_STATISTICS)
    return next(g["id"] for g in data["groups"] if g["disciplineId"] == discipline and g["name"] == name)


def confirm_group(s, group: str, confirmed: bool = True, revision: int | None = None):
    return s.put(f"/groups/{group}/confirmation", json={"confirmed": confirmed}, revision=revision)


def group_of(data: dict, group: str) -> dict:
    return next(g for g in data["groups"] if g["id"] == group)


# ---------------------------------------------------------------------------------------------------------------
# Повна імпортована група
# ---------------------------------------------------------------------------------------------------------------


def test_complete_imported_group_is_confirmed(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    data = map_math(s)
    group = group_id(data, "1")
    before = revision(s)

    r = confirm_group(s, group)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert revision(s) == before + 1
    after = s.input()
    assert group_of(after, group)["status"] == "COMPLETE"
    assert next(d for d in after["disciplines"] if d["id"] == discipline_id(after, MATH_STATISTICS))["dataComplete"]


def test_repeated_confirmation_of_complete_imported_group_is_noop(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    group = group_id(map_math(s), "1")
    assert confirm_group(s, group).status_code == 200
    before = revision(s)

    r = confirm_group(s, group)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert revision(s) == before


def test_confirmation_of_complete_imported_group_can_be_cancelled(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    group = group_id(map_math(s), "1")
    assert confirm_group(s, group).status_code == 200

    r = confirm_group(s, group, confirmed=False)

    assert r.status_code == 200, r.text
    assert group_of(s.input(), group)["status"] == "UNCHECKED_MISSING_DATA"


# ---------------------------------------------------------------------------------------------------------------
# Прогалини: 409 GROUP_INCOMPLETE
# ---------------------------------------------------------------------------------------------------------------


def test_group_with_unknown_weeks_cannot_be_confirmed(new_session):
    s = session_with(
        new_session,
        schedule_of(
            row(course=COURSE, group="1", weeks="5-3"),
            row(course=COURSE, group="2", weeks="2-11", day="Вівторок"),
        ),
    )
    data = map_math(s)
    broken, complete = group_id(data, "1"), group_id(data, "2")
    before = revision(s)

    error = assert_error(confirm_group(s, broken), 409, "GROUP_INCOMPLETE")

    assert error["message"]
    assert revision(s) == before, "відмова ревізію не змінює"
    assert group_of(s.input(), broken)["status"] == "UNCHECKED_MISSING_DATA"
    assert confirm_group(s, complete).status_code == 200, "інша група тієї самої дисципліни підтверджується"


def test_group_of_discipline_with_unresolved_record_cannot_be_confirmed(new_session):
    lab = schedule_of(row(course=COURSE, group="Лабораторна"), row(course=COURSE, group="1", weeks="2-11"))
    s = session_with(new_session, lab)
    data = map_math(s)
    assert [r["code"] for r in data["unresolvedRecords"]] == ["UNSUPPORTED_LESSON_MODEL"]
    before = revision(s)

    assert_error(confirm_group(s, group_id(data, "1")), 409, "GROUP_INCOMPLETE")

    assert revision(s) == before


def test_duplicate_group_cannot_be_confirmed(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    s = session_with(new_session, first, second)
    data = map_math(s)
    duplicates = [g["id"] for g in data["groups"] if g["name"] == "1"]
    assert len(duplicates) == 2
    before = revision(s)

    for group in duplicates:
        assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE")

    assert revision(s) == before


def test_group_stays_unconfirmed_after_failed_attempt_and_gaps_are_visible_in_input(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="5-3")))
    data = map_math(s)
    group = group_id(data, "1")

    assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE")

    after = s.input()
    assert group_of(after, group)["status"] == "UNCHECKED_MISSING_DATA"
    assert any(i["code"] == "INCOMPLETE_GROUP" and i["groupId"] == group for i in after["issues"])
    assert any(
        x["calendarPlacement"]["status"] == "UNPLACED" and "MISSING_WEEKS" in x["calendarPlacement"]["reasons"]
        for x in after["lessons"]
        if group in x["groupIds"]
    )


# ---------------------------------------------------------------------------------------------------------------
# Доступ і ревізія (контроль)
# ---------------------------------------------------------------------------------------------------------------


def test_imported_group_of_another_session_is_not_found(new_session):
    owner = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    foreign = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    group = group_id(map_math(owner), "1")
    map_math(foreign)

    assert_error(confirm_group(foreign, group), 404, "RESOURCE_NOT_FOUND")


def test_missing_if_match_is_rejected_for_imported_group(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    group = group_id(map_math(s), "1")

    r = s.client.put(f"{API}/groups/{group}/confirmation", json={"confirmed": True}, headers={"X-Session-ID": s.id})

    assert_error(r, 428, "PRECONDITION_REQUIRED")


def test_stale_revision_is_rejected_for_imported_group(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    group = group_id(map_math(s), "1")

    assert_error(confirm_group(s, group, revision=s.revision + 5), 412, "INPUT_REVISION_MISMATCH")
    assert group_of(s.input(), group)["status"] == "UNCHECKED_MISSING_DATA"


# ---------------------------------------------------------------------------------------------------------------
# Доповнення за ШІ-рев'ю (тести додано до виправлення; код не змінювався)
# ---------------------------------------------------------------------------------------------------------------


def test_confirmed_group_that_later_gets_a_gap_cannot_be_confirmed_again(new_session):
    """Чинним підтвердження лишається, лише поки прогалин немає: після дубля з другого файлу повтор дає 409."""
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    s = session_with(new_session, first)
    group = group_id(map_math(s), "1")
    assert confirm_group(s, group).status_code == 200
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    items(s.upload([("SCHEDULE", "s2.xlsx", second)]))
    map_math(s)
    assert group_of(s.input(), group)["status"] == "UNCHECKED_MISSING_DATA", "дубль зробив підтвердження нечинним"
    before = revision(s)

    assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE")

    assert revision(s) == before


def test_manual_group_of_discipline_with_unresolved_record_is_blocked_too(new_session):
    """Фіксує поточну поведінку: нерозв'язаний запис блокує всі групи дисципліни, зокрема ручні (НП-2,
    domain-model.md §5.1). Чи застосовується це до групи з суто ручними заняттями, у `api.md` §6 не визначено
    (відкрите питання, `04-schedules-mapping.md` §14)."""
    lab = schedule_of(row(course=COURSE, group="Лабораторна"), row(course=COURSE, group="1", weeks="2-11"))
    s = session_with(new_session, lab)
    data = map_math(s)
    discipline = discipline_id(data, MATH_STATISTICS)
    created = s.post(f"/disciplines/{discipline}/groups", json={"name": "М1"})
    assert created.status_code == 201, created.text
    manual = created.json()["data"]["groupId"]
    lesson = {
        "type": "PRACTICE",
        "groupIds": [manual],
        "day": 3,
        "startTime": "13:30",
        "endTime": "14:50",
        "weeks": list(range(1, 15)),
        "room": None,
        "teacher": None,
    }
    assert s.post(f"/disciplines/{discipline}/lessons", json=lesson).status_code == 201

    assert_error(confirm_group(s, manual), 409, "GROUP_INCOMPLETE")



# ---------------------------------------------------------------------------------------------------------------
# Причини відмови в тілі 409 (PR #217: клієнт показує причини з відповіді, а не виводить їх сам)
# ---------------------------------------------------------------------------------------------------------------


def gap_codes(error: dict) -> list[str]:
    for item in error["details"]:
        assert item["path"] == "/confirmed", item
        assert item["message"], item
    return [item["code"] for item in error["details"]]


def test_incomplete_group_error_names_unplaced_lesson_gap(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="5-3")))
    group = group_id(map_math(s), "1")

    error = assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE")

    assert gap_codes(error) == ["UNPLACED_LESSON"]


def test_incomplete_group_error_names_unresolved_record_gap(new_session):
    lab = schedule_of(row(course=COURSE, group="Лабораторна"), row(course=COURSE, group="1", weeks="2-11"))
    s = session_with(new_session, lab)
    group = group_id(map_math(s), "1")

    error = assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE")

    assert gap_codes(error) == ["UNRESOLVED_RECORD"]


def test_incomplete_group_error_names_unresolved_duplicate_gap(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    s = session_with(new_session, first, second)
    data = map_math(s)
    duplicates = [g["id"] for g in data["groups"] if g["name"] == "1"]

    for group in duplicates:
        error = assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE")
        assert "UNRESOLVED_DUPLICATE" in gap_codes(error)


def test_incomplete_group_error_has_no_repeated_gap_codes(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="5-3"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    s = session_with(new_session, first, second)
    data = map_math(s)

    for group in [g["id"] for g in data["groups"] if g["name"] == "1"]:
        codes = gap_codes(assert_error(confirm_group(s, group), 409, "GROUP_INCOMPLETE"))
        assert codes and len(codes) == len(set(codes)), codes
