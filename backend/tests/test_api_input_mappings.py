"""`GET /input`: поле `mappings` (Епік 4, 4.3, частина B4w, #92; api.md §3 `InputDTO.mappings`; data-model.md §7).

Тести зафіксовано до реалізації. Потребують тестової БД (`TEST_DATABASE_URL`). Еталонний розклад — весняний, тож сесії
створюються зі `SPRING`.

`mappings` віддає лише чинні зіставлення: курси мають бути серед `scheduleCourses` (`04-schedules-mapping.md` §11),
а дисципліна — в ефективному наборі. Те, що не пройшло ці межі, у сховищі лишається, але в DTO не потрапляє.
"""
import uuid

from test_api_input_schedule import set_mappings
from test_api_mapping import MATH_STATISTICS, OPTIMIZATION, confirm, course_id, discipline_id
from test_api_schedule_courses import WEB_ANALYTICS_COURSE, session_with_inp_and_schedule


def pairs(data: dict) -> list[tuple[str, tuple[str, ...]]]:
    return [(m["disciplineId"], tuple(m["courseRecordIds"])) for m in data["mappings"]]


def test_no_confirmations_give_empty_mappings(new_session):
    s = session_with_inp_and_schedule(new_session)

    assert s.input()["mappings"] == []


def test_confirmed_mapping_is_returned_and_survives_reload(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    assert confirm(s, discipline, course).status_code == 200

    first, second = s.input(), s.input()

    assert first["mappings"] == [{"disciplineId": discipline, "courseRecordIds": [course]}]
    assert second == first, "перезавантаження віддає те саме без нового запиту"


def test_replaced_mapping_is_returned_once_with_new_courses(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline = discipline_id(data, MATH_STATISTICS)
    first, second = course_id(data, MATH_STATISTICS), course_id(data, WEB_ANALYTICS_COURSE)
    assert confirm(s, discipline, first).status_code == 200
    assert confirm(s, discipline, second).status_code == 200

    assert pairs(s.input()) == [(discipline, (second,))]


def test_mappings_of_several_disciplines_keep_saved_order(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    math, optimization = discipline_id(data, MATH_STATISTICS), discipline_id(data, OPTIMIZATION)
    math_course, optimization_course = course_id(data, MATH_STATISTICS), course_id(data, OPTIMIZATION)
    assert confirm(s, optimization, optimization_course).status_code == 200
    assert confirm(s, math, math_course).status_code == 200

    assert pairs(s.input()) == [(optimization, (optimization_course,)), (math, (math_course,))]


def test_every_mapped_course_is_a_schedule_course(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    assert confirm(s, discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)).status_code == 200

    result = s.input()
    known = {c["id"] for c in result["scheduleCourses"]}
    assert result["mappings"] and all(set(m["courseRecordIds"]) <= known for m in result["mappings"])


def test_mapping_to_course_outside_active_schedules_is_not_returned(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline = discipline_id(data, MATH_STATISTICS)
    set_mappings(db, s.id, [{"disciplineId": discipline, "courseRecordIds": [str(uuid.uuid4())]}])

    result = s.input()

    assert result["mappings"] == []
    current = next(d for d in result["disciplines"] if d["id"] == discipline)
    assert current["status"] != "CONFIRMED", "зіставлення поза чинними розкладами нічого не підтверджує"
    assert current["status"] == "NEEDS_MATCHING_CONFIRMATION"
    assert discipline in {c["disciplineId"] for c in result["mappingCandidates"]}, "кандидати не ховаються"


def test_partly_stale_mapping_returns_only_active_courses(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    set_mappings(db, s.id, [{"disciplineId": discipline, "courseRecordIds": [str(uuid.uuid4()), course]}])

    assert pairs(s.input()) == [(discipline, (course,))]


def test_mapping_of_discipline_outside_effective_set_is_not_returned(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    course = course_id(data, MATH_STATISTICS)
    set_mappings(db, s.id, [{"disciplineId": str(uuid.uuid4()), "courseRecordIds": [course]}])

    result = s.input()

    assert result["mappings"] == []


def test_mapping_and_candidates_are_consistent(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    assert confirm(s, discipline, course).status_code == 200

    result = s.input()
    candidate_disciplines = {c["disciplineId"] for c in result["mappingCandidates"]}
    candidate_courses = {i for c in result["mappingCandidates"] for i in c["courseRecordIds"]}

    assert discipline not in candidate_disciplines, "зіставлена дисципліна не отримує нових кандидатів"
    assert course not in candidate_courses, "зіставлений курс не пропонується іншим дисциплінам"


def test_reading_mappings_does_not_change_revision(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    assert confirm(s, discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)).status_code == 200
    revision = s.get("/session").json()["meta"]["inputRevision"]

    assert s.input() == s.input()
    assert s.get("/session").json()["meta"]["inputRevision"] == revision
