"""`GET /input`: `scheduleCourses` і `mappingCandidates` (Епік 4, 4.3, частина A; api.md §3, §6; US-06).

Тести зафіксовано до реалізації. Потребують тестової БД (`TEST_DATABASE_URL`). Еталонний розклад — весняний, тож сесії
створюються зі `SPRING`. Чисті функції перевіряють `test_domain_matching.py` і `test_domain_schedule_courses.py`.

Еталони: з 7 курсів `schedule_sample.xlsx` чотири збігаються з весняними дисциплінами `inp_sample_2025_2026.pdf` точно,
один («…веб аналітики» проти «…веб-аналітики») — наближено, два («Глибинне навчання…», «Комп’ютерна
вірусологія») поза ІНП;
весняні «Big Data і аналітика» та «Менеджмент стартапів» у розкладі відсутні. Нічого не зіставляється автоматично
(НП-8).
"""
from conftest import fixture_bytes
from test_api_files_schedule import items, other_schedule, schedule_rows
from test_parser_schedule_xlsx import build_xlsx, row

SCHEDULE = fixture_bytes("schedule_sample.xlsx")
INP = fixture_bytes("inp_sample_2025_2026.pdf")
NOT_A_TEMPLATE = fixture_bytes("schedule_not_a_template.xlsx")

WEB_ANALYTICS_DISCIPLINE = "Статистичні основи веб-аналітики"
WEB_ANALYTICS_COURSE = "Статистичні основи веб аналітики"
EXACT_DISCIPLINES = {
    "Математична статистика",
    "Методи оптимізації та дослідження операцій",
    "Рівняння математичної фізики",
    "Якісна теорія диференціальних рівнянь",
}
OUTSIDE_INP_COURSES = {"Глибинне навчання для задач комп’ютерного зору", "Комп’ютерна вірусологія"}


def session_with_inp_and_schedule(new_session):
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))
    return s


def names_by_id(data: dict) -> dict[str, str]:
    return {c["id"]: c["name"] for c in data["scheduleCourses"]}


def candidates_by_discipline(data: dict) -> dict[str, list[dict]]:
    discipline_names = {d["id"]: d["name"] for d in data["disciplines"]}
    result: dict[str, list[dict]] = {}
    for candidate in data["mappingCandidates"]:
        result.setdefault(discipline_names[candidate["disciplineId"]], []).append(candidate)
    return result


# ---------------------------------------------------------------------------------------------------------------
# scheduleCourses
# ---------------------------------------------------------------------------------------------------------------


def test_input_without_schedules_has_no_courses_or_candidates(new_session):
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    data = s.input()
    assert data["scheduleCourses"] == [] and data["mappingCandidates"] == []


def test_schedule_courses_list_every_course_with_candidate_or_without(new_session, db):
    s = session_with_inp_and_schedule(new_session)
    data = s.input()
    courses = data["scheduleCourses"]
    assert len(courses) == 7
    assert OUTSIDE_INP_COURSES <= {c["name"] for c in courses}, "курси без кандидата теж видимі"
    [stored] = schedule_rows(db, s.id)
    [schedule_file] = [f for f in data["files"] if f["sourceType"] == "SCHEDULE"]
    for c in courses:
        assert set(c) == {"id", "fileId", "name", "location"}
        assert c["fileId"] == schedule_file["id"]
        assert c["location"]
    stored_courses = stored["payload"]["courses"]
    assert {c["id"] for c in courses} == {c["id"] for c in stored_courses}, "id — це courseRecordId знімка"
    assert {c["name"]: c["location"] for c in courses} == {c["name"]: c["sourceLocation"] for c in stored_courses}


def test_failed_schedule_gives_no_courses(new_session):
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    [item] = items(s.upload([("SCHEDULE", "bad.xlsx", NOT_A_TEMPLATE)]))
    assert item["file"]["status"] == "FAILED"
    data = s.input()
    assert data["scheduleCourses"] == [] and data["mappingCandidates"] == []


def test_courses_of_two_schedules_carry_their_own_file_id(new_session):
    s = session_with_inp_and_schedule(new_session)
    items(s.upload([("SCHEDULE", "b.xlsx", other_schedule())]))
    data = s.input()
    schedule_ids = [f["id"] for f in data["files"] if f["sourceType"] == "SCHEDULE"]
    assert len(schedule_ids) == 2
    assert [c["fileId"] for c in data["scheduleCourses"]].count(schedule_ids[0]) == 7
    assert [c["fileId"] for c in data["scheduleCourses"]].count(schedule_ids[1]) == 1


# ---------------------------------------------------------------------------------------------------------------
# mappingCandidates
# ---------------------------------------------------------------------------------------------------------------


def test_candidates_for_sample_pair_with_match_kinds(new_session):
    data = session_with_inp_and_schedule(new_session).input()
    courses = names_by_id(data)
    found = candidates_by_discipline(data)
    assert set(found) == EXACT_DISCIPLINES | {WEB_ANALYTICS_DISCIPLINE}, "для решти дисциплін кандидатів немає"
    for name in EXACT_DISCIPLINES:
        [candidate] = found[name]
        assert candidate["matchKind"] == "EXACT"
        assert [courses[i] for i in candidate["courseRecordIds"]] == [name]
    [approximate] = found[WEB_ANALYTICS_DISCIPLINE]
    assert approximate["matchKind"] == "APPROXIMATE"
    assert [courses[i] for i in approximate["courseRecordIds"]] == [WEB_ANALYTICS_COURSE]


def test_candidates_refer_to_listed_courses_and_disciplines(new_session):
    data = session_with_inp_and_schedule(new_session).input()
    course_ids = {c["id"] for c in data["scheduleCourses"]}
    discipline_ids = {d["id"] for d in data["disciplines"]}
    assert data["mappingCandidates"]
    for candidate in data["mappingCandidates"]:
        assert set(candidate) == {"disciplineId", "courseRecordIds", "matchKind"}
        assert candidate["disciplineId"] in discipline_ids
        assert candidate["courseRecordIds"] and set(candidate["courseRecordIds"]) <= course_ids
        assert len(set(candidate["courseRecordIds"])) == len(candidate["courseRecordIds"])


def test_only_disciplines_of_the_session_semester_get_candidates(new_session):
    """«Методи оптимізації…» є і в осінньому, і у весняному семестрі ІНП; у весняній сесії — один кандидат."""
    data = session_with_inp_and_schedule(new_session).input()
    assert [d["name"] for d in data["disciplines"]].count("Методи оптимізації та дослідження операцій") == 1
    assert len(data["mappingCandidates"]) == 5


def test_same_course_name_in_two_schedules_is_grouped_into_one_candidate(new_session):
    s = session_with_inp_and_schedule(new_session)
    items(s.upload([("SCHEDULE", "b.xlsx", build_xlsx([row(course="математична статистика, Тестенко А.Б.")]))]))
    data = s.input()
    [candidate] = candidates_by_discipline(data)["Математична статистика"]
    assert candidate["matchKind"] == "EXACT"
    assert len(candidate["courseRecordIds"]) == 2
    candidate_files = {c["fileId"] for c in data["scheduleCourses"] if c["id"] in candidate["courseRecordIds"]}
    assert candidate_files == {f["id"] for f in data["files"] if f["sourceType"] == "SCHEDULE"}


def test_candidates_confirm_nothing_and_do_not_change_input(new_session):
    s = session_with_inp_and_schedule(new_session)
    revision = s.revision
    first = s.input()
    second = s.input()
    assert first == second, "відповідь детермінована"
    assert first["mappings"] == []
    assert first["groups"] == [] and first["lessons"] == []
    assert s.get("/session").json()["meta"]["inputRevision"] == revision
