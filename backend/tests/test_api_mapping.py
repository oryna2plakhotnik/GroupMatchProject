"""`PUT /disciplines/{id}/mapping` (Епік 4, 4.3, частина B; api.md §6, §10; `04-schedules-mapping.md` §6.4, §11; US-06).

Тести зафіксовано до реалізації. Потребують тестової БД (`TEST_DATABASE_URL`). Еталонний розклад — весняний, тож сесії
створюються зі `SPRING`. Кандидати й `scheduleCourses` перевіряє `test_api_schedule_courses.py`; тут — підтвердження.

`mappings` у `GET /input` підключає окрема частина (B4w), тому збереження перевіряється в `workspaces.changes`, а
видимий наслідок — зникнення підтвердженого курсу й дисципліни з `mappingCandidates`.

Еталони: чотири весняні дисципліни збігаються з курсами точно, «Статистичні основи веб-аналітики» — наближено
(«…веб аналітики»); «Big Data і аналітика» та «Менеджмент стартапів» у розкладі відсутні. Нічого не зіставляється
автоматично (НП-8).
"""
import uuid

from conftest import API, fixture_bytes
from sqlalchemy import text
from test_api_files_schedule import items
from test_api_schedule_courses import (
    OUTSIDE_INP_COURSES,
    WEB_ANALYTICS_COURSE,
    WEB_ANALYTICS_DISCIPLINE,
    names_by_id,
    session_with_inp_and_schedule,
)

MATH_STATISTICS = "Математична статистика"
OPTIMIZATION = "Методи оптимізації та дослідження операцій"
NOT_A_TEMPLATE = fixture_bytes("schedule_not_a_template.xlsx")


def discipline_id(data: dict, name: str) -> str:
    return next(d["id"] for d in data["disciplines"] if d["name"] == name)


def course_id(data: dict, name: str) -> str:
    return next(i for i, n in names_by_id(data).items() if n == name)


def stored_mappings(db, session_id: str) -> list[dict]:
    with db.connect() as conn:
        changes = conn.execute(
            text("SELECT changes FROM workspaces WHERE session_id = :id"), {"id": session_id}
        ).scalar_one()
    return changes["mappings"]


def revision(s) -> int:
    return s.get("/session").json()["meta"]["inputRevision"]


def confirm(s, discipline: str, *course_ids: str, revision: int | None = None):
    return s.put(f"/disciplines/{discipline}/mapping", json={"courseRecordIds": list(course_ids)}, revision=revision)


def candidate_pairs(data: dict) -> set[tuple[str, str]]:
    return {(c["disciplineId"], cid) for c in data["mappingCandidates"] for cid in c["courseRecordIds"]}


def assert_error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code, error
    return error


# ---------------------------------------------------------------------------------------------------------------
# Успішне підтвердження
# ---------------------------------------------------------------------------------------------------------------


def test_confirm_exact_candidate_saves_mapping_and_bumps_revision(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    before = revision(s)

    r = confirm(s, discipline, course)

    assert r.status_code == 200, r.text
    mutation = r.json()["data"]
    assert mutation["changed"] is True
    assert discipline in mutation["affectedEntityIds"]
    assert mutation["resultReset"] is False
    assert r.json()["meta"]["inputRevision"] == before + 1 == revision(s)
    assert stored_mappings(db, s.id) == [{"disciplineId": discipline, "courseRecordIds": [course]}]


def test_confirmed_course_and_discipline_leave_candidates(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    assert (discipline, course) in candidate_pairs(data)

    assert confirm(s, discipline, course).status_code == 200

    after = s.input()
    assert not any(pair[0] == discipline for pair in candidate_pairs(after)), "дисципліна вже зіставлена"
    assert not any(pair[1] == course for pair in candidate_pairs(after)), "курс уже зіставлено"
    other = discipline_id(data, OPTIMIZATION)
    assert any(pair[0] == other for pair in candidate_pairs(after)), "інші кандидати не зачеплено"


def test_confirm_approximate_candidate(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, WEB_ANALYTICS_DISCIPLINE), course_id(data, WEB_ANALYTICS_COURSE)

    assert confirm(s, discipline, course).status_code == 200
    assert stored_mappings(db, s.id) == [{"disciplineId": discipline, "courseRecordIds": [course]}]


def test_mapping_may_cover_several_courses_of_one_discipline(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline = discipline_id(data, MATH_STATISTICS)
    first, second = course_id(data, MATH_STATISTICS), course_id(data, WEB_ANALYTICS_COURSE)

    assert confirm(s, discipline, first, second).status_code == 200
    assert stored_mappings(db, s.id) == [{"disciplineId": discipline, "courseRecordIds": [first, second]}]


def test_student_may_confirm_course_that_is_not_a_candidate(new_session, db):
    """Підтвердження не обмежене кандидатами: достатньо, щоб курс належав чинному розкладу (§6.4)."""
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline = discipline_id(data, "Big Data і аналітика")
    assert not any(pair[0] == discipline for pair in candidate_pairs(data))
    course = course_id(data, sorted(OUTSIDE_INP_COURSES)[0])

    assert confirm(s, discipline, course).status_code == 200
    assert stored_mappings(db, s.id) == [{"disciplineId": discipline, "courseRecordIds": [course]}]


def test_mappings_of_different_disciplines_are_independent(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    math, optimization = discipline_id(data, MATH_STATISTICS), discipline_id(data, OPTIMIZATION)

    assert confirm(s, math, course_id(data, MATH_STATISTICS)).status_code == 200
    assert confirm(s, optimization, course_id(data, OPTIMIZATION)).status_code == 200
    assert {m["disciplineId"] for m in stored_mappings(db, s.id)} == {math, optimization}


# ---------------------------------------------------------------------------------------------------------------
# Повтор і заміна
# ---------------------------------------------------------------------------------------------------------------


def test_repeating_same_value_is_noop(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    assert confirm(s, discipline, course).status_code == 200
    before = revision(s)

    r = confirm(s, discipline, course)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert revision(s) == before, "no-op не збільшує ревізію"
    assert stored_mappings(db, s.id) == [{"disciplineId": discipline, "courseRecordIds": [course]}]


def test_new_value_replaces_mapping_of_same_discipline(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline = discipline_id(data, MATH_STATISTICS)
    first, second = course_id(data, MATH_STATISTICS), course_id(data, WEB_ANALYTICS_COURSE)
    assert confirm(s, discipline, first).status_code == 200
    before = revision(s)

    r = confirm(s, discipline, second)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert revision(s) == before + 1
    assert stored_mappings(db, s.id) == [{"disciplineId": discipline, "courseRecordIds": [second]}], (
        "запис дисципліни оновлено, а не додано другий; власні курси дисципліни не є конфліктом із самою собою"
    )


# ---------------------------------------------------------------------------------------------------------------
# Конфлікт
# ---------------------------------------------------------------------------------------------------------------


def test_course_already_mapped_to_other_discipline_conflicts(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    owner, other = discipline_id(data, MATH_STATISTICS), discipline_id(data, OPTIMIZATION)
    course = course_id(data, MATH_STATISTICS)
    assert confirm(s, owner, course).status_code == 200
    before = revision(s)
    saved = stored_mappings(db, s.id)

    assert_error(confirm(s, other, course), 409, "MAPPING_CONFLICT")

    assert revision(s) == before, "невдала мутація не змінює ревізію"
    assert stored_mappings(db, s.id) == saved


def test_conflict_on_any_course_of_the_list_rejects_whole_request(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    owner, other = discipline_id(data, MATH_STATISTICS), discipline_id(data, OPTIMIZATION)
    taken, free = course_id(data, MATH_STATISTICS), course_id(data, OPTIMIZATION)
    assert confirm(s, owner, taken).status_code == 200
    saved = stored_mappings(db, s.id)

    assert_error(confirm(s, other, free, taken), 409, "MAPPING_CONFLICT")

    assert stored_mappings(db, s.id) == saved, "жодного курсу зі списку не збережено"


# ---------------------------------------------------------------------------------------------------------------
# Валідація тіла
# ---------------------------------------------------------------------------------------------------------------


def test_unknown_course_id_is_invalid_reference(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, known = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)
    before = revision(s)

    error = assert_error(confirm(s, discipline, known, str(uuid.uuid4())), 422, "VALIDATION_FAILED")

    assert any(d["path"] == "/courseRecordIds/1" and d["code"] == "INVALID_REFERENCE" for d in error["details"]), error
    assert revision(s) == before
    assert stored_mappings(db, s.id) == []


def test_id_of_discipline_is_not_a_course(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline = discipline_id(data, MATH_STATISTICS)

    error = assert_error(confirm(s, discipline, discipline), 422, "VALIDATION_FAILED")

    assert any(d["path"] == "/courseRecordIds/0" and d["code"] == "INVALID_REFERENCE" for d in error["details"]), error


def test_course_of_failed_schedule_does_not_exist(new_session, db):
    """FAILED-розклад не дає курсів: лишається лише ID, якого в чинних знімках немає."""
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))]))
    [item] = items(s.upload([("SCHEDULE", "bad.xlsx", NOT_A_TEMPLATE)]))
    assert item["file"]["status"] == "FAILED"
    discipline = discipline_id(s.input(), MATH_STATISTICS)

    error = assert_error(confirm(s, discipline, str(uuid.uuid4())), 422, "VALIDATION_FAILED")

    assert any(d["code"] == "INVALID_REFERENCE" for d in error["details"]), error
    assert stored_mappings(db, s.id) == []


def test_empty_course_list_is_rejected(new_session):
    s = session_with_inp_and_schedule(new_session)
    discipline = discipline_id(s.input(), MATH_STATISTICS)

    error = assert_error(confirm(s, discipline), 422, "VALIDATION_FAILED")

    assert any(d["path"] == "/courseRecordIds" and d["code"] == "REQUIRED" for d in error["details"]), error


def test_duplicate_course_ids_are_rejected(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)

    error = assert_error(confirm(s, discipline, course, course), 422, "VALIDATION_FAILED")

    assert any(d["path"] == "/courseRecordIds" and d["code"] == "DUPLICATE" for d in error["details"]), error


def test_malformed_body_is_rejected(new_session):
    s = session_with_inp_and_schedule(new_session)
    discipline = discipline_id(s.input(), MATH_STATISTICS)

    for body in ({}, {"courseRecordIds": "x"}, {"courseRecordIds": ["not-a-uuid"]}, {"courseRecordIds": [1]}):
        r = s.put(f"/disciplines/{discipline}/mapping", json=body)
        assert_error(r, 422, "VALIDATION_FAILED")


# ---------------------------------------------------------------------------------------------------------------
# Доступ і ревізія
# ---------------------------------------------------------------------------------------------------------------


def test_unknown_discipline_is_not_found(new_session):
    s = session_with_inp_and_schedule(new_session)
    course = course_id(s.input(), MATH_STATISTICS)

    assert_error(confirm(s, str(uuid.uuid4()), course), 404, "RESOURCE_NOT_FOUND")


def test_course_id_is_not_a_discipline(new_session):
    s = session_with_inp_and_schedule(new_session)
    course = course_id(s.input(), MATH_STATISTICS)

    assert_error(confirm(s, course, course), 404, "RESOURCE_NOT_FOUND")


def test_discipline_of_another_session_is_not_found_and_not_disclosed(new_session, db):
    owner = session_with_inp_and_schedule(new_session)
    foreign = session_with_inp_and_schedule(new_session)
    own_data = owner.input()
    discipline, course = discipline_id(own_data, MATH_STATISTICS), course_id(foreign.input(), MATH_STATISTICS)
    before = revision(foreign)

    assert_error(confirm(foreign, discipline, course), 404, "RESOURCE_NOT_FOUND")

    assert revision(foreign) == before and stored_mappings(db, foreign.id) == []
    assert stored_mappings(db, owner.id) == []


def test_course_of_another_session_is_invalid_reference(new_session, db):
    owner = session_with_inp_and_schedule(new_session)
    foreign = session_with_inp_and_schedule(new_session)
    discipline = discipline_id(owner.input(), MATH_STATISTICS)
    foreign_course = course_id(foreign.input(), MATH_STATISTICS)

    error = assert_error(confirm(owner, discipline, foreign_course), 422, "VALIDATION_FAILED")

    assert any(d["code"] == "INVALID_REFERENCE" for d in error["details"]), error
    assert stored_mappings(db, owner.id) == []


def test_missing_if_match_is_rejected(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)

    r = s.client.put(
        f"{API}/disciplines/{discipline}/mapping", json={"courseRecordIds": [course]}, headers={"X-Session-ID": s.id}
    )

    assert_error(r, 428, "PRECONDITION_REQUIRED")


def test_stale_revision_is_rejected_and_nothing_is_saved(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)

    r = confirm(s, discipline, course, revision=s.revision + 5)

    assert_error(r, 412, "INPUT_REVISION_MISMATCH")
    assert stored_mappings(db, s.id) == []


def test_missing_session_header_is_rejected(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)

    r = s.client.put(f"{API}/disciplines/{discipline}/mapping", json={"courseRecordIds": [course]})

    assert_error(r, 400, "SESSION_REQUIRED")


def test_unknown_session_is_not_found(new_session):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    discipline, course = discipline_id(data, MATH_STATISTICS), course_id(data, MATH_STATISTICS)

    r = s.client.put(
        f"{API}/disciplines/{discipline}/mapping",
        json={"courseRecordIds": [course]},
        headers={"X-Session-ID": str(uuid.uuid4()), "If-Match": f'"input-{s.revision}"'},
    )

    assert_error(r, 404, "SESSION_NOT_FOUND")
