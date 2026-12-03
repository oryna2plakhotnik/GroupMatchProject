"""Зміна зіставлення скасовує підтвердження груп зі зміненим складом (Епік 4, #198; domain-model.md §3.4; рев'ю #216).

Тести зафіксовано до реалізації; потребують `TEST_DATABASE_URL`. Не змінювати й не пропускати.

`PUT /disciplines/{id}/mapping` може прибрати чи додати курси (файли), тому в групах зміняться заняття чи джерела
(зокрема в обʼєднаній групі). Підтвердження таких груп скасовується; групи, склад яких не змінився, лишаються
підтвердженими.
"""

from test_api_confirmation_schedule import (
    COURSE,
    confirm_group,
    group_id,
    group_of,
    map_math,
    schedule_of,
    session_with,
)
from test_api_corrections_imported import OPTIMIZATION
from test_api_duplicate_resolution import decide
from test_api_mapping import MATH_STATISTICS, discipline_id
from test_parser_schedule_xlsx import row

LECTURE = row(course=COURSE, group="лекція", day="П'ятниця", weeks="2-11")


def math_courses(data: dict) -> list[dict]:
    return [c for c in data["scheduleCourses"] if c["name"] == MATH_STATISTICS]


def course_of_file(s, data: dict, index: int) -> str:
    file_id = [f for f in data["files"] if f["sourceType"] == "SCHEDULE"][index]["id"]
    return next(c["id"] for c in math_courses(data) if c["fileId"] == file_id)


def put_mapping(s, data: dict, course_ids: list[str]):
    return s.put(f"/disciplines/{discipline_id(data, MATH_STATISTICS)}/mapping", json={"courseRecordIds": course_ids})


def status_of_group_one(s) -> str:
    data = s.input()
    return group_of(data, group_id(data, "1"))["status"]


def test_removing_a_file_of_a_merged_confirmed_group_cancels_its_confirmation(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"), LECTURE)
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"), LECTURE)
    s = session_with(new_session, first, second)
    data = map_math(s)
    ids = [g["id"] for g in data["groups"] if g["name"] == "1"]
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    assert confirm_group(s, group_id(s.input(), "1")).status_code == 200
    assert status_of_group_one(s) == "COMPLETE"

    r = put_mapping(s, s.input(), [course_of_file(s, s.input(), 0)])

    assert r.status_code == 200, r.text
    assert status_of_group_one(s) == "UNCHECKED_MISSING_DATA", "склад групи змінився: підтвердити заново"


def test_mapping_of_another_discipline_keeps_confirmations(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"), LECTURE)
    other = schedule_of(row(course=f"{OPTIMIZATION}, Тестенко А.Б.", group="1", weeks="2-11", day="Середа"))
    s = session_with(new_session, first, other)
    data = map_math(s)
    assert confirm_group(s, group_id(data, "1")).status_code == 200
    assert status_of_group_one(s) == "COMPLETE"
    optimization = [c["id"] for c in data["scheduleCourses"] if c["name"] == OPTIMIZATION]
    assert s.put(f"/disciplines/{discipline_id(data, OPTIMIZATION)}/mapping", json={"courseRecordIds": optimization})

    assert status_of_group_one(s) == "COMPLETE"


def test_adding_a_course_that_brings_a_lecture_cancels_the_confirmation(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(LECTURE, row(course=COURSE, group="2", weeks="2-11", day="Середа"))
    s = session_with(new_session, first, second)
    data = s.input()
    assert put_mapping(s, data, [course_of_file(s, data, 0)]).status_code == 200
    assert confirm_group(s, group_id(s.input(), "1")).status_code == 200
    assert status_of_group_one(s) == "COMPLETE"

    r = put_mapping(s, s.input(), [c["id"] for c in math_courses(s.input())])

    assert r.status_code == 200, r.text
    assert status_of_group_one(s) == "UNCHECKED_MISSING_DATA", "нова спільна лекція змінила склад групи"
