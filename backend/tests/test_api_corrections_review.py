"""Рев'ю PR #187 (daffiss, звіт `architect-reviewer`): зауваження 1, 3 і 5. Окремий файл: зафіксовані тести 8.2 і 8.4
не змінюються. Тести БД працюють лише на `TEST_DATABASE_URL`.

1. Правка `disciplineId` (спільна лекція на дисципліну ІНП) і `groupIds` із ручними групами дисциплін ІНП залежить від
   ІНП: після заміни ІНП такий id недійсний, тож правка входить до impact і прибирається.
3. Невідомі поля імпортованого заняття не дають хибної помилки: пара часу перевіряється лише коли відомі обидва.
5. `_valid_time` не падає на непервинних цифрах (`²`) у знімку.
"""

import pytest
from test_api_confirmation_schedule import map_math, schedule_of, session_with
from test_api_corrections_imported import COURSE, MONDAY, TUESDAY, error_of, find_lesson, lesson_on, stored_changes
from test_api_replacement import impact_data, rich  # noqa: F401  (фікстура)
from test_parser_schedule_xlsx import row

from app.domain.schedule_records import placement_reasons

# --- 1. правки, залежні від дисциплін ІНП --------------------------------------------------------------


def test_lecture_moved_to_an_inp_discipline_is_a_dependent_edit_of_the_inp(rich):  # noqa: F811
    s = rich.s
    lecture = lesson_on(s.input(), MONDAY)
    assert s.patch(f"/lessons/{lecture['id']}", json={"disciplineId": rich.opt}).status_code == 200

    data = impact_data(rich.impact(rich.inp))

    assert data["affectedEditCount"] == 2, "правка типу дисципліни й правка лекції з новою дисципліною ІНП"


def test_confirmed_inp_replacement_removes_the_edit_with_a_stale_discipline_id(rich, db):  # noqa: F811
    s = rich.s
    lecture = lesson_on(s.input(), MONDAY)
    assert s.patch(f"/lessons/{lecture['id']}", json={"disciplineId": rich.opt}).status_code == 200

    r = rich.replace(rich.inp, open_inp(), accept=True, filename="inp.pdf")

    assert r.status_code == 200, r.text
    assert r.json()["data"]["removedDependentChanges"]["editCount"] == 2
    edited = {e["recordId"] for e in stored_changes(db, s)["recordEdits"]}
    assert lecture["id"] not in edited, "правка з недійсним id дисципліни не лишається в даних"
    assert {rich.tuesday["id"], rich.b_lesson["id"]} <= edited, "правки, що не залежать від ІНП, збережено"


def test_edit_with_a_manual_group_of_an_inp_discipline_is_a_dependent_edit_of_the_inp(rich, db):  # noqa: F811
    s = rich.s
    patched = s.patch(f"/lessons/{rich.tuesday['id']}", json={"groupIds": [rich.g1, rich.manual_group]})
    assert patched.status_code == 200, patched.text

    assert impact_data(rich.impact(rich.inp))["affectedEditCount"] == 2, "правка типу й правка складу груп"
    assert rich.replace(rich.inp, open_inp(), accept=True, filename="inp.pdf").status_code == 200
    assert rich.tuesday["id"] not in {e["recordId"] for e in stored_changes(db, s)["recordEdits"]}


def open_inp() -> bytes:
    from conftest import fixture_bytes

    return fixture_bytes("inp_with_attestation.pdf")


# --- 3. невідомі поля заняття --------------------------------------------------------------------------


def unknown_time_lesson(new_session):
    s = session_with(new_session, schedule_of(row(day="Вівторок", time="уточнюється", course=COURSE, group="1")))
    data = map_math(s)
    lesson = lesson_on(data, TUESDAY)
    assert lesson["startTime"] is None and lesson["endTime"] is None, "час заняття невідомий"
    return s, lesson


@pytest.mark.parametrize("body", [{"startTime": "23:59"}, {"endTime": "00:00"}, {"endTime": "00:01"}])
def test_patching_one_of_two_unknown_times_is_not_rejected_by_a_placeholder(new_session, body):
    s, lesson = unknown_time_lesson(new_session)

    r = s.patch(f"/lessons/{lesson['id']}", json=body)

    assert r.status_code == 200, r.text
    edited = find_lesson(s, lesson["id"])
    field = next(iter(body))
    assert edited[field] == body[field]
    other = "endTime" if field == "startTime" else "startTime"
    assert edited[other] is None, "невідомий час не заповнюється припущенням"


def test_both_times_known_after_patch_are_still_checked(new_session):
    s, lesson = unknown_time_lesson(new_session)

    error = error_of(
        s.patch(f"/lessons/{lesson['id']}", json={"startTime": "12:00", "endTime": "11:00"}), 422, "VALIDATION_FAILED"
    )

    assert any(d["path"] == "/endTime" for d in error["details"])
    assert find_lesson(s, lesson["id"])["startTime"] is None


def test_patch_with_a_known_start_and_a_later_known_end_fixes_the_unknown_time(new_session):
    s, lesson = unknown_time_lesson(new_session)

    assert s.patch(f"/lessons/{lesson['id']}", json={"startTime": "10:00", "endTime": "11:20"}).status_code == 200

    fixed = find_lesson(s, lesson["id"])
    assert (fixed["startTime"], fixed["endTime"]) == ("10:00", "11:20")
    assert fixed["calendarPlacement"]["status"] == "PLACEABLE"


# --- 5. `_valid_time` ----------------------------------------------------------------------------------


@pytest.mark.parametrize("start", ["1²:30", "10:3²", "²0:30"])
def test_placement_with_non_ascii_digits_in_time_is_invalid_not_a_crash(start):
    reasons = placement_reasons(
        period_confirmed=True,
        membership_known=True,
        duplicate=False,
        day=1,
        start_time=start,
        end_time="23:00",
        weeks=[1],
    )

    assert reasons == ["INVALID_TIME"]
