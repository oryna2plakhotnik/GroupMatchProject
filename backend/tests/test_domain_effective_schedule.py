"""Записи розкладу в ефективному наборі (Епік 4, 4.2, #92; data-model.md §6.3, §8; domain-model.md §3.3–§3.5, §5.1;
api.md §3). Тести зафіксовано до реалізації. БД не потрібна.

Контракт, на який спираються тести (розширення `domain/effective.py`; нові поля мають значення за замовчуванням, тож
наявні конструктори `Discipline`, `Group`, `EffectiveInput` у тестах Епіку 2 не змінюються):

- `build_effective_input(semester, week_count, files, changes)` — сигнатура та сама; кандидати зіставлення
  обчислюються всередині через `domain/matching.py::mapping_candidates` і `domain/schedule_courses.py`;
- `Group.sources: list[SourceRef]` — походження імпортованої групи (`fileId`, `generation`, id запису,
  `sourceLocation`);
- `Lesson.day`, `start_time`, `end_time`, `weeks` можуть бути `None`; `Lesson.sources: list[SourceRef]`;
  `Lesson.placement_status` (`PLACEABLE` / `UNPLACED`) і `Lesson.placement_reasons: list[str]` (`api.md` §3);
- `EffectiveInput.unresolved_records: list[UnresolvedRecord]` з полями `id`, `file_id`, `discipline_id`, `group_ids`,
  `location`, `code`, `message` (`api.md` §3 `UnresolvedRecordDTO`).

Зіставлення в `WorkspaceChanges.mappings` — словники `{"disciplineId", "courseRecordIds"}` (типізує частина B4b).
Рішення Т1 (24.11): дублі груп між файлами виявляються в 4.2; `PERIOD_UNCONFIRMED` — одне issue на кожну зіставлену
дисципліну з записами такого файлу (`recordId = null`), файл без зіставлених дисциплін issue не отримує (§14 п. 8).
"""

from collections import Counter

import pytest
from conftest import fixture_bytes

from app.domain.effective import SourceFile, build_effective_input
from app.parsers.inp import parse_inp
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from app.schemas.workspace import WorkspaceChanges

SEMESTER = "SPRING"
WEEK_COUNT = 15
SLOT = "08:30", "09:50"


# ---------------------------------------------------------------------------------------------------------------
# Синтетичні знімки
# ---------------------------------------------------------------------------------------------------------------


def inp(*names: str, file_id: str = "inp") -> SourceFile:
    """ІНП із дисциплінами весняного семестру; id дисципліни — `d:<назва>`."""
    disciplines = [
        {"id": f"d:{n}", "name": n, "type": "MANDATORY", "semester": SEMESTER, "sourceLocation": f"Рядок {i}"}
        for i, n in enumerate(names, start=1)
    ]
    return SourceFile(file_id, 1, "INP", "PROCESSED", {"schemaVersion": 1, "disciplines": disciplines})


def lesson(
    lesson_id: str,
    course: str,
    kind: str = "PRACTICE",
    groups: tuple[str, ...] = (),
    *,
    day: int | None = 1,
    time: tuple[str | None, str | None] = SLOT,
    weeks: list[int] | None = None,
) -> dict:
    return {
        "id": lesson_id,
        "courseId": course,
        "type": kind,
        "groupRecordIds": list(groups),
        "day": day,
        "startTime": time[0],
        "endTime": time[1],
        "weeks": [1, 2, 3] if weeks is None else weeks,
        "room": "1-101",
        "teacher": None,
        "sourceLocation": f"Аркуш 1, рядок {lesson_id}",
    }


def no_weeks(data: dict) -> dict:
    return {**data, "weeks": None}


def schedule(
    file_id: str,
    courses: dict[str, str],
    groups: dict[str, tuple[str, str]] | None = None,
    lessons: list[dict] | None = None,
    unresolved: list[dict] | None = None,
    *,
    semester: str | None = SEMESTER,
    status: str = "PROCESSED",
    generation: int = 1,
) -> SourceFile:
    """courses: id → назва; groups: id → (courseId, назва)."""
    payload = {
        "schemaVersion": 1,
        "periodEvidence": {"academicYearStart": 2025, "semester": semester},
        "courses": [{"id": c, "name": n, "sourceLocation": f"Аркуш 1, рядок {c}"} for c, n in courses.items()],
        "groups": [
            {"id": g, "courseId": c, "name": n, "sourceLocation": f"Аркуш 1, рядок {g}"}
            for g, (c, n) in (groups or {}).items()
        ],
        "lessons": lessons or [],
        "unresolvedRecords": unresolved or [],
    }
    return SourceFile(file_id, generation, "SCHEDULE", status, None if status == "FAILED" else payload)


def unresolved(record_id: str, course: str | None, code: str = "UNRESOLVED_MEMBERSHIP") -> dict:
    return {
        "id": record_id,
        "courseId": course,
        "groupRecordIds": [],
        "code": code,
        "sourceLocation": f"Аркуш 1, рядок {record_id}",
        "message": "Не вказано групу: рядок не включено до занять.",
    }


def changes(**data) -> WorkspaceChanges:
    return WorkspaceChanges.model_validate(data)


def mapping(discipline: str, *courses: str) -> dict:
    return {"disciplineId": f"d:{discipline}", "courseRecordIds": list(courses)}


def build(files: list[SourceFile], week_count: int = WEEK_COUNT, **data):
    return build_effective_input(SEMESTER, week_count, files, changes(**data))


def by_id(items) -> dict:
    return {x.id: x for x in items}


def issues_of(effective, code: str) -> list:
    return [i for i in effective.issues if i.code == code]


ALGEBRA = "Алгебра"


def algebra_schedule(**kwargs) -> SourceFile:
    """Алгебра: лекція для всіх груп і дві групи практичних (g1 має два практичні)."""
    return schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [
            lesson("lec", "c1", "LECTURE", day=1),
            lesson("p1a", "c1", groups=("g1",), day=2),
            lesson("p1b", "c1", groups=("g1",), day=4),
            lesson("p2", "c1", groups=("g2",), day=3),
        ],
        **kwargs,
    )


# ---------------------------------------------------------------------------------------------------------------
# Еталон: справжні знімки парсерів ІНП і розкладу
# ---------------------------------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def sample():
    """Знімки еталонів, як їх зберігає `POST /files`: ІНП і весняний розклад."""
    inp_payload = parse_inp(fixture_bytes("inp_sample_2025_2026.pdf"))
    schedule_payload, _ = parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    files = [
        SourceFile("inp", 1, "INP", "PROCESSED", inp_payload),
        SourceFile("sched", 1, "SCHEDULE", "PROCESSED", schedule_payload),
    ]
    return files, schedule_payload


def sample_ids(sample, discipline_name: str, course_name: str) -> tuple[str, str]:
    files, payload = sample
    effective = build_effective_input(SEMESTER, WEEK_COUNT, files, WorkspaceChanges())
    discipline = next(d for d in effective.disciplines if d.name == discipline_name)
    course = next(c for c in payload["courses"] if c["name"] == course_name)
    return discipline.id, course["id"]


MATCHED = {
    "Математична статистика": "Математична статистика",
    "Методи оптимізації та дослідження операцій": "Методи оптимізації та дослідження операцій",
    "Рівняння математичної фізики": "Рівняння математичної фізики",
    "Статистичні основи веб-аналітики": "Статистичні основи веб аналітики",
    "Якісна теорія диференціальних рівнянь": "Якісна теорія диференціальних рівнянь",
}


def test_sample_without_mapping_adds_nothing_and_marks_candidates(sample):
    files, _ = sample
    effective = build_effective_input(SEMESTER, WEEK_COUNT, files, WorkspaceChanges(plan_list_confirmed=True))
    assert effective.groups == [] and effective.lessons == [] and effective.unresolved_records == []
    status = {d.name: d.status for d in effective.disciplines}
    for name in MATCHED:
        assert status[name] == "NEEDS_MATCHING_CONFIRMATION", name
    assert status["Big Data і аналітика"] == "NOT_FOUND_IN_SCHEDULE"
    assert status["Менеджмент стартапів"] == "NOT_FOUND_IN_SCHEDULE"
    needs = {d.id for d in effective.disciplines if d.status == "NEEDS_MATCHING_CONFIRMATION"}
    assert all(not d.data_complete for d in effective.disciplines if d.id in needs)
    assert not [i for i in effective.issues if i.discipline_id in needs], "ні MISSING_SCHEDULE, ні MAPPING_UNCONFIRMED"
    assert {i.discipline_id for i in issues_of(effective, "MISSING_SCHEDULE")} == {
        d.id for d in effective.disciplines if d.status == "NOT_FOUND_IN_SCHEDULE"
    }
    assert effective.readiness == "PARTIAL"


def test_sample_mapped_course_gives_its_groups_and_lessons_with_record_ids(sample):
    files, payload = sample
    discipline_id, course_id = sample_ids(sample, "Математична статистика", "Математична статистика")
    effective = build_effective_input(
        SEMESTER,
        WEEK_COUNT,
        files,
        changes(mappings=[{"disciplineId": discipline_id, "courseRecordIds": [course_id]}]),
    )
    record_groups = [g for g in payload["groups"] if g["courseId"] == course_id]
    record_lessons = [x for x in payload["lessons"] if x["courseId"] == course_id]
    assert {g.id for g in effective.groups} == {g["id"] for g in record_groups}, "id групи = id запису знімка"
    assert {x.id for x in effective.lessons} == {x["id"] for x in record_lessons}
    for g in effective.groups:
        record = next(r for r in record_groups if r["id"] == g.id)
        assert (g.discipline_id, g.name, g.added_manually) == (discipline_id, record["name"], False)
        assert [(s.file_id, s.generation, s.record_id, s.location) for s in g.sources] == [
            ("sched", 1, record["id"], record["sourceLocation"])
        ]
    for x in effective.lessons:
        record = next(r for r in record_lessons if r["id"] == x.id)
        assert (x.discipline_id, x.type, x.day, x.start_time, x.end_time, x.weeks, x.room, x.teacher) == (
            discipline_id,
            record["type"],
            record["day"],
            record["startTime"],
            record["endTime"],
            record["weeks"],
            record["room"],
            record["teacher"],
        )
        assert x.added_manually is False
        assert [(s.file_id, s.generation, s.record_id, s.location) for s in x.sources] == [
            ("sched", 1, record["id"], record["sourceLocation"])
        ]
        assert (x.placement_status, x.placement_reasons) == ("PLACEABLE", [])
    discipline = next(d for d in effective.disciplines if d.id == discipline_id)
    assert discipline.status == "CONFIRMED"
    assert not [i for i in issues_of(effective, "MISSING_SCHEDULE") if i.discipline_id == discipline_id]
    # Групи не підтверджено: склад занять студент ще не перевірив.
    assert all(g.status == "UNCHECKED_MISSING_DATA" for g in effective.groups)
    assert {i.group_id for i in issues_of(effective, "INCOMPLETE_GROUP")} == {g.id for g in effective.groups}


def test_sample_all_matched_courses_counts_and_week_count(sample):
    files, payload = sample
    mappings = []
    for discipline_name, course_name in MATCHED.items():
        discipline_id, course_id = sample_ids(sample, discipline_name, course_name)
        mappings.append({"disciplineId": discipline_id, "courseRecordIds": [course_id]})
    mapped_courses = {m["courseRecordIds"][0] for m in mappings}
    effective = build_effective_input(SEMESTER, 10, files, changes(mappings=mappings))
    assert len(effective.groups) == sum(1 for g in payload["groups"] if g["courseId"] in mapped_courses) == 9
    assert len(effective.lessons) == sum(1 for x in payload["lessons"] if x["courseId"] in mapped_courses) == 17
    assert all(x.placement_status == "PLACEABLE" for x in effective.lessons)
    assert effective.effective_week_count == 13, "заняття розкладу розширюють effectiveWeekCount"
    assert all(d.status == "CONFIRMED" for d in effective.disciplines if d.name in MATCHED)
    unmapped = {c["id"] for c in payload["courses"]} - mapped_courses
    unmapped_lessons = {r["id"] for r in payload["lessons"] if r["courseId"] in unmapped}
    assert unmapped_lessons and not [x for x in effective.lessons if x.id in unmapped_lessons]


def test_sample_lecture_is_one_lesson_for_all_groups(sample):
    files, _ = sample
    discipline_id, course_id = sample_ids(sample, "Математична статистика", "Математична статистика")
    effective = build_effective_input(
        SEMESTER, WEEK_COUNT, files, changes(mappings=[{"disciplineId": discipline_id, "courseRecordIds": [course_id]}])
    )
    lectures = [x for x in effective.lessons if x.type == "LECTURE"]
    assert len(lectures) == 1
    assert sorted(lectures[0].group_ids) == sorted(g.id for g in effective.groups)
    for g in effective.groups:
        assert lectures[0].id in g.lesson_ids
    assert Counter(i for g in effective.groups for i in g.lesson_ids)[lectures[0].id] == len(effective.groups)


# ---------------------------------------------------------------------------------------------------------------
# Що потрапляє в набір
# ---------------------------------------------------------------------------------------------------------------


def test_unmapped_course_and_course_outside_inp_are_not_in_the_set():
    files = [inp(ALGEBRA), algebra_schedule()]
    effective = build(files)
    assert effective.groups == [] and effective.lessons == []
    assert effective.discipline(f"d:{ALGEBRA}").status == "NEEDS_MATCHING_CONFIRMATION"

    other = schedule("f1", {"c9": "Курс поза ІНП"}, {"g9": ("c9", "1")}, [lesson("p9", "c9", groups=("g9",))])
    effective = build([inp(ALGEBRA), other])
    assert effective.groups == [] and effective.lessons == []
    assert effective.discipline(f"d:{ALGEBRA}").status == "NOT_FOUND_IN_SCHEDULE"


def test_mapping_includes_only_mapped_courses():
    data = schedule(
        "f1",
        {"c1": ALGEBRA, "c2": "Геометрія"},
        {"g1": ("c1", "1"), "g2": ("c2", "1")},
        [lesson("p1", "c1", groups=("g1",)), lesson("p2", "c2", groups=("g2",))],
    )
    effective = build([inp(ALGEBRA, "Геометрія"), data], mappings=[mapping(ALGEBRA, "c1")])
    assert [g.id for g in effective.groups] == ["g1"]
    assert [x.id for x in effective.lessons] == ["p1"]
    assert effective.discipline("d:Геометрія").status == "NEEDS_MATCHING_CONFIRMATION"


def test_failed_and_other_semester_schedules_are_ignored():
    control = build([inp(ALGEBRA), algebra_schedule()], mappings=[mapping(ALGEBRA, "c1")])
    assert control.groups and control.lessons, "контроль: чинний розклад того самого семестру входить"
    failed = algebra_schedule(status="FAILED")
    effective = build([inp(ALGEBRA), failed], mappings=[mapping(ALGEBRA, "c1")])
    assert effective.groups == [] and effective.lessons == []

    autumn = algebra_schedule(semester="AUTUMN")
    effective = build([inp(ALGEBRA), autumn], mappings=[mapping(ALGEBRA, "c1")])
    assert effective.groups == [] and effective.lessons == [], "розклад іншого семестру не входить (§8 п. 2)"


def test_practice_links_only_its_groups_and_two_practices_stay_separate():
    effective = build([inp(ALGEBRA), algebra_schedule()], mappings=[mapping(ALGEBRA, "c1")])
    lessons = by_id(effective.lessons)
    assert lessons["p1a"].group_ids == ["g1"] and lessons["p1b"].group_ids == ["g1"]
    assert lessons["p2"].group_ids == ["g2"]
    groups = by_id(effective.groups)
    assert set(groups["g1"].lesson_ids) == {"lec", "p1a", "p1b"}
    assert set(groups["g2"].lesson_ids) == {"lec", "p2"}


def test_lecture_links_imported_and_manual_groups_and_manual_lecture_links_imported():
    manual_group = {"id": "m1", "disciplineId": f"d:{ALGEBRA}", "name": "Ручна"}
    manual_lecture = {
        "id": "ml",
        "disciplineId": f"d:{ALGEBRA}",
        "type": "LECTURE",
        "groupIds": [],
        "day": 5,
        "startTime": "10:00",
        "endTime": "11:20",
        "weeks": [1],
        "room": None,
        "teacher": None,
    }
    effective = build(
        [inp(ALGEBRA), algebra_schedule()],
        mappings=[mapping(ALGEBRA, "c1")],
        manualGroups=[manual_group],
        manualLessons=[manual_lecture],
    )
    lessons = by_id(effective.lessons)
    assert sorted(lessons["lec"].group_ids) == ["g1", "g2", "m1"], "лекція розкладу — для всіх груп, зокрема ручних"
    assert sorted(lessons["ml"].group_ids) == ["g1", "g2", "m1"], "ручна лекція — і для імпортованих груп"
    assert lessons["ml"].added_manually is True and lessons["ml"].sources == []
    assert (lessons["ml"].placement_status, lessons["ml"].placement_reasons) == ("PLACEABLE", [])
    assert set(by_id(effective.groups)["m1"].lesson_ids) == {"lec", "ml"}


def test_mapping_to_several_courses_of_several_files():
    first = schedule("f1", {"c1": ALGEBRA}, {"g1": ("c1", "1")}, [lesson("p1", "c1", groups=("g1",))])
    second = schedule(
        "f2", {"c2": "Алгебра (ФЕН)"}, {"g2": ("c2", "2")}, [lesson("p2", "c2", groups=("g2",))], generation=3
    )
    effective = build([inp(ALGEBRA), first, second], mappings=[mapping(ALGEBRA, "c1", "c2")])
    groups = by_id(effective.groups)
    assert set(groups) == {"g1", "g2"}
    assert [(s.file_id, s.generation) for s in groups["g2"].sources] == [("f2", 3)]


# ---------------------------------------------------------------------------------------------------------------
# calendarPlacement
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("record", "reasons"),
    [
        (lesson("x", "c1", groups=("g1",), day=None), {"MISSING_DAY"}),
        (lesson("x", "c1", groups=("g1",), time=(None, None)), {"MISSING_TIME"}),
        (no_weeks(lesson("x", "c1", groups=("g1",))), {"MISSING_WEEKS"}),
        (lesson("x", "c1", groups=("g1",), weeks=[]), {"MISSING_WEEKS"}),
        (lesson("x", "c1", groups=("g1",), time=("10:00", "09:00")), {"INVALID_TIME"}),
        (no_weeks(lesson("x", "c1", groups=("g1",), day=None, time=(None, None))), {
            "MISSING_DAY",
            "MISSING_TIME",
            "MISSING_WEEKS",
        }),
    ],
)
def test_lesson_with_unknown_coordinates_is_unplaced_with_reasons(record, reasons):
    data = schedule("f1", {"c1": ALGEBRA}, {"g1": ("c1", "1")}, [record])
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])
    [x] = effective.lessons
    assert x.placement_status == "UNPLACED"
    assert set(x.placement_reasons) == reasons
    assert len(x.placement_reasons) == len(reasons), "причини без повторів"


def test_unknown_values_are_not_filled_with_assumptions():
    record = no_weeks(lesson("x", "c1", groups=("g1",), day=None, time=(None, None)))
    data = schedule("f1", {"c1": ALGEBRA}, {"g1": ("c1", "1")}, [record])
    [x] = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")]).lessons
    assert (x.day, x.start_time, x.end_time, x.weeks) == (None, None, None, None)


def test_unplaced_lesson_does_not_extend_week_count_with_unknown_weeks():
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1")},
        [no_weeks(lesson("x", "c1", groups=("g1",))), lesson("y", "c1", groups=("g1",), weeks=[17])],
    )
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])
    assert effective.effective_week_count == 17


def test_unknown_period_makes_lessons_unplaced_with_one_issue_per_mapped_discipline():
    data = schedule(
        "f1",
        {"c1": ALGEBRA, "c2": "Геометрія", "c3": "Курс поза ІНП"},
        {"g1": ("c1", "1"), "g2": ("c2", "1"), "g3": ("c3", "1")},
        [
            lesson("p1", "c1", groups=("g1",)),
            lesson("p1b", "c1", groups=("g1",), day=2),
            lesson("p2", "c2", groups=("g2",)),
            lesson("p3", "c3", groups=("g3",)),
        ],
        semester=None,
    )
    effective = build(
        [inp(ALGEBRA, "Геометрія"), data],
        mappings=[mapping(ALGEBRA, "c1"), mapping("Геометрія", "c2")],
        confirmedGroupIds=["g1", "g2"],
    )
    assert {x.id for x in effective.lessons} == {"p1", "p1b", "p2"}
    for x in effective.lessons:
        assert x.placement_status == "UNPLACED" and "PERIOD_UNCONFIRMED" in x.placement_reasons
    period = issues_of(effective, "PERIOD_UNCONFIRMED")
    assert sorted(i.discipline_id for i in period) == [f"d:{ALGEBRA}", "d:Геометрія"]
    assert all(i.group_id is None and i.record_id is None and i.message for i in period)
    assert all(g.status == "UNCHECKED_MISSING_DATA" for g in effective.groups), "період не підтверджено"


def test_unknown_period_file_without_mapped_disciplines_gives_no_issue():
    data = algebra_schedule(semester=None)
    effective = build([inp(ALGEBRA), data])
    assert issues_of(effective, "PERIOD_UNCONFIRMED") == []
    assert effective.discipline(f"d:{ALGEBRA}").status == "NEEDS_MATCHING_CONFIRMATION", "курс файлу — кандидат"


# ---------------------------------------------------------------------------------------------------------------
# Повнота груп і статус дисципліни
# ---------------------------------------------------------------------------------------------------------------


def test_confirmed_imported_groups_with_full_data_are_complete():
    effective = build(
        [inp(ALGEBRA), algebra_schedule()],
        mappings=[mapping(ALGEBRA, "c1")],
        confirmedGroupIds=["g1", "g2"],
        planListConfirmed=True,
    )
    assert all(g.status == "COMPLETE" for g in effective.groups)
    discipline = effective.discipline(f"d:{ALGEBRA}")
    assert discipline.status == "CONFIRMED" and discipline.data_complete is True
    assert effective.issues == []
    assert effective.readiness == "FULL"


def test_unconfirmed_imported_group_is_incomplete_with_issue():
    effective = build([inp(ALGEBRA), algebra_schedule()], mappings=[mapping(ALGEBRA, "c1")], confirmedGroupIds=["g1"])
    groups = by_id(effective.groups)
    assert groups["g1"].status == "COMPLETE"
    assert groups["g2"].status == "UNCHECKED_MISSING_DATA"
    assert [i.group_id for i in issues_of(effective, "INCOMPLETE_GROUP")] == ["g2"]
    assert effective.discipline(f"d:{ALGEBRA}").data_complete is False


def test_confirmed_group_with_unknown_weeks_is_not_complete():
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [no_weeks(lesson("p1", "c1", groups=("g1",))), lesson("p2", "c1", groups=("g2",))],
    )
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")], confirmedGroupIds=["g1", "g2"])
    groups = by_id(effective.groups)
    assert groups["g1"].status == "UNCHECKED_MISSING_DATA", "невідомі тижні — не COMPLETE (domain-model.md §3.4)"
    assert groups["g2"].status == "COMPLETE"


def test_unplaced_lecture_makes_every_group_of_the_discipline_incomplete():
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [
            lesson("lec", "c1", "LECTURE", day=None),
            lesson("p1", "c1", groups=("g1",)),
            lesson("p2", "c1", groups=("g2",)),
        ],
    )
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")], confirmedGroupIds=["g1", "g2"])
    assert {g.id for g in effective.groups} == {"g1", "g2"}
    assert all(g.status == "UNCHECKED_MISSING_DATA" for g in effective.groups), "лекція обов'язкова для всіх груп"


def test_candidate_does_not_override_manual_group_or_no_scheduled_classes():
    manual_group = {"id": "m1", "disciplineId": f"d:{ALGEBRA}", "name": "Ручна"}
    manual_lesson = {
        "id": "ml",
        "disciplineId": f"d:{ALGEBRA}",
        "type": "PRACTICE",
        "groupIds": ["m1"],
        "day": 5,
        "startTime": "10:00",
        "endTime": "11:20",
        "weeks": [1],
        "room": None,
        "teacher": None,
    }
    effective = build(
        [inp(ALGEBRA, "Геометрія"), schedule("f1", {"c1": ALGEBRA, "c2": "Геометрія"})],
        manualGroups=[manual_group],
        manualLessons=[manual_lesson],
        noScheduledClassesDisciplineIds=["d:Геометрія"],
    )
    assert effective.discipline(f"d:{ALGEBRA}").status == "CONFIRMED"
    assert effective.discipline("d:Геометрія").status == "NO_SCHEDULED_CLASSES"


# ---------------------------------------------------------------------------------------------------------------
# Нерозв'язані записи
# ---------------------------------------------------------------------------------------------------------------


def test_record_without_course_is_always_unresolved():
    data = schedule("f1", {"c1": ALGEBRA}, unresolved=[unresolved("u1", None)])
    effective = build([inp(ALGEBRA), data])
    [record] = effective.unresolved_records
    assert (record.id, record.file_id, record.discipline_id, record.group_ids) == ("u1", "f1", None, [])
    assert (record.location, record.code) == ("Аркуш 1, рядок u1", "UNRESOLVED_MEMBERSHIP")
    assert record.message
    [issue] = issues_of(effective, "UNRESOLVED_MEMBERSHIP")
    assert (issue.discipline_id, issue.group_id, issue.record_id) == (None, None, "u1")
    assert effective.readiness == "PARTIAL"


def test_record_of_unmapped_course_is_not_unresolved():
    data = schedule("f1", {"c1": ALGEBRA}, unresolved=[unresolved("u1", "c1", "UNSUPPORTED_LESSON_MODEL")])
    effective = build([inp(ALGEBRA), data])
    assert effective.unresolved_records == []
    assert issues_of(effective, "UNSUPPORTED_LESSON_MODEL") == []


def test_record_of_mapped_course_belongs_to_discipline_and_blocks_its_groups():
    data = algebra_schedule(unresolved=[unresolved("u1", "c1", "UNSUPPORTED_LESSON_MODEL")])
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")], confirmedGroupIds=["g1", "g2"])
    [record] = effective.unresolved_records
    assert (record.discipline_id, record.code) == (f"d:{ALGEBRA}", "UNSUPPORTED_LESSON_MODEL")
    [issue] = issues_of(effective, "UNSUPPORTED_LESSON_MODEL")
    assert (issue.discipline_id, issue.record_id) == (f"d:{ALGEBRA}", "u1")
    # Належність запису невідома: повноту груп дисципліни не можна підтвердити (НП-2, domain-model.md §5.1).
    assert all(g.status == "UNCHECKED_MISSING_DATA" for g in effective.groups)


# ---------------------------------------------------------------------------------------------------------------
# Можливі дублі груп між файлами (US-09.1)
# ---------------------------------------------------------------------------------------------------------------


def two_files_with_group(first_name: str = "3", second_name: str = "3", second_course: str = ALGEBRA) -> list:
    first = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", first_name)},
        [lesson("p1", "c1", groups=("g1",), day=1)],
    )
    second = schedule(
        "f2",
        {"c2": second_course},
        {"g2": ("c2", second_name)},
        [lesson("p2", "c2", groups=("g2",), day=2), lesson("p2b", "c2", groups=("g2",), day=4)],
    )
    return [first, second]


def test_same_group_of_same_discipline_in_two_files_is_a_possible_duplicate():
    effective = build(
        [inp(ALGEBRA), *two_files_with_group()],
        mappings=[mapping(ALGEBRA, "c1", "c2")],
        confirmedGroupIds=["g1", "g2"],
    )
    assert {g.id for g in effective.groups} == {"g1", "g2"}, "записи не об'єднуються мовчки"
    assert {x.id for x in effective.lessons} == {"p1", "p2", "p2b"}, "інше заняття тієї самої групи не відкидається"
    for x in effective.lessons:
        assert x.placement_status == "UNPLACED" and "UNRESOLVED_DUPLICATE" in x.placement_reasons, x.id
    assert all(g.status == "UNCHECKED_MISSING_DATA" for g in effective.groups), "групу-дубль не можна підтвердити"
    duplicates = issues_of(effective, "UNRESOLVED_DUPLICATE")
    assert sorted(i.group_id for i in duplicates) == ["g1", "g2"]
    assert all(i.discipline_id == f"d:{ALGEBRA}" and i.message for i in duplicates)
    assert effective.readiness == "PARTIAL"


def test_same_group_name_in_different_disciplines_is_not_a_duplicate():
    effective = build(
        [inp(ALGEBRA, "Геометрія"), *two_files_with_group(second_course="Геометрія")],
        mappings=[mapping(ALGEBRA, "c1"), mapping("Геометрія", "c2")],
        confirmedGroupIds=["g1", "g2"],
    )
    assert issues_of(effective, "UNRESOLVED_DUPLICATE") == []
    assert {x.id for x in effective.lessons} == {"p1", "p2", "p2b"}
    assert all(x.placement_status == "PLACEABLE" for x in effective.lessons)
    assert {g.id for g in effective.groups if g.status == "COMPLETE"} == {"g1", "g2"}


def test_different_groups_of_same_discipline_in_two_files_are_not_duplicates():
    effective = build(
        [inp(ALGEBRA), *two_files_with_group(second_name="4")],
        mappings=[mapping(ALGEBRA, "c1", "c2")],
        confirmedGroupIds=["g1", "g2"],
    )
    assert issues_of(effective, "UNRESOLVED_DUPLICATE") == []
    assert {x.id for x in effective.lessons} == {"p1", "p2", "p2b"}
    assert all(x.placement_status == "PLACEABLE" for x in effective.lessons)


# ---------------------------------------------------------------------------------------------------------------
# Детермінованість
# ---------------------------------------------------------------------------------------------------------------


def test_result_is_deterministic():
    files = [inp(ALGEBRA), algebra_schedule(unresolved=[unresolved("u1", None)])]
    data = {"mappings": [mapping(ALGEBRA, "c1")], "confirmedGroupIds": ["g1"]}
    first = build(files, **data)
    assert first.groups and first.lessons and first.unresolved_records
    assert first == build(files, **data)


# ---------------------------------------------------------------------------------------------------------------
# Доповнення за ШІ-рев'ю PR 4.2 (тести додано до виправлення)
# ---------------------------------------------------------------------------------------------------------------


def test_no_incomplete_group_issue_for_groups_of_no_scheduled_classes_discipline():
    """api.md §3 InputIssue, domain-model.md §3.5: така дисципліна повна й вибору групи не потребує."""
    effective = build(
        [inp(ALGEBRA), algebra_schedule()],
        mappings=[mapping(ALGEBRA, "c1")],
        noScheduledClassesDisciplineIds=[f"d:{ALGEBRA}"],
    )
    assert effective.discipline(f"d:{ALGEBRA}").status == "NO_SCHEDULED_CLASSES"
    assert {g.id for g in effective.groups} == {"g1", "g2"}, "групи лишаються видимими"
    assert issues_of(effective, "INCOMPLETE_GROUP") == []


def test_lesson_of_unknown_type_has_unknown_membership_and_blocks_groups():
    """api.md §3 допускає `type = null`: належність такого заняття невідома (НП-2), повноту груп не підтвердити."""
    unknown = {**lesson("x", "c1", groups=("g1",)), "type": None}
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [unknown, lesson("p1", "c1", groups=("g1",)), lesson("p2", "c1", groups=("g2",))],
    )
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")], confirmedGroupIds=["g1", "g2"])
    x = by_id(effective.lessons)["x"]
    assert x.placement_status == "UNPLACED" and "UNRESOLVED_MEMBERSHIP" in x.placement_reasons
    assert all(g.status == "UNCHECKED_MISSING_DATA" for g in effective.groups)


# ---------------------------------------------------------------------------------------------------------------
# Доповнення за рев'ю PR #145 (тести додано до виправлення)
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("variant", ["failed", "other_semester"])
def test_mapping_to_course_absent_from_active_files_of_semester_does_not_confirm(variant):
    """domain-model.md §3.3: CONFIRMED — лише за зіставленням із курсом чинного розкладу обраного семестру."""
    data = algebra_schedule(status="FAILED") if variant == "failed" else algebra_schedule(semester="AUTUMN")
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])
    discipline = effective.discipline(f"d:{ALGEBRA}")
    assert discipline.status == "NOT_FOUND_IN_SCHEDULE"
    assert [i.discipline_id for i in issues_of(effective, "MISSING_SCHEDULE")] == [f"d:{ALGEBRA}"]
    assert effective.mapping_candidates == [], "курс іншого семестру чи FAILED-файлу не пропонується"


def test_stale_mapping_does_not_hide_candidates():
    """Зіставлення з курсом, якого вже немає в чинних файлах, не підтверджує дисципліну й не ховає кандидатів."""
    effective = build([inp(ALGEBRA), algebra_schedule()], mappings=[mapping(ALGEBRA, "gone")])
    assert effective.discipline(f"d:{ALGEBRA}").status == "NEEDS_MATCHING_CONFIRMATION"
    assert [c.discipline_id for c in effective.mapping_candidates] == [f"d:{ALGEBRA}"]
    assert effective.groups == [] and effective.lessons == []


def test_record_without_course_blocks_groups_of_mapped_disciplines_of_its_file():
    """Запис без курсу може належати будь-якій зіставленій дисципліні свого файлу (AGENTS.md §6, НП-2)."""
    first = algebra_schedule(unresolved=[unresolved("u1", None)])
    second = schedule(
        "f2", {"c2": "Геометрія"}, {"h1": ("c2", "1")}, [lesson("q1", "c2", groups=("h1",))]
    )
    effective = build(
        [inp(ALGEBRA, "Геометрія"), first, second],
        mappings=[mapping(ALGEBRA, "c1"), mapping("Геометрія", "c2")],
        confirmedGroupIds=["g1", "g2", "h1"],
    )
    groups = by_id(effective.groups)
    assert groups["g1"].status == groups["g2"].status == "UNCHECKED_MISSING_DATA"
    assert effective.discipline(f"d:{ALGEBRA}").data_complete is False
    assert groups["h1"].status == "COMPLETE", "запис іншого файлу групи цього файлу не блокує"
    assert effective.discipline("d:Геометрія").data_complete is True


def test_unplaced_reasons_follow_contract_order():
    """Порядок причин — як у переліку `api.md` §3 CalendarPlacementDTO."""
    record = no_weeks(lesson("x", "c1", groups=("g1",), day=None, time=(None, None)))
    data = schedule("f1", {"c1": ALGEBRA}, {"g1": ("c1", "1")}, [record], semester=None)
    [x] = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")]).lessons
    assert x.placement_reasons == ["PERIOD_UNCONFIRMED", "MISSING_DAY", "MISSING_TIME", "MISSING_WEEKS"]


def test_unplaced_lesson_with_known_weeks_extends_week_count():
    """domain-model.md §2: max за всіма заняттями ефективного набору, зокрема нерозміщеними."""
    data = schedule(
        "f1", {"c1": ALGEBRA}, {"g1": ("c1", "1")}, [lesson("x", "c1", groups=("g1",), weeks=[18])], semester=None
    )
    effective = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])
    [x] = effective.lessons
    assert x.placement_status == "UNPLACED"
    assert effective.effective_week_count == 18


# ---------------------------------------------------------------------------------------------------------------
# Рішення щодо дублів (Епік 4, 4.6, #179; data-model.md §8 крок 4)
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("decision", ["MERGE_SAME", "KEEP_DISTINCT"])
def test_decision_removes_unresolved_duplicate_and_keeps_all_records(decision):
    effective = build(
        [inp(ALGEBRA), *two_files_with_group()],
        mappings=[mapping(ALGEBRA, "c1", "c2")],
        confirmedGroupIds=["g1", "g2"],
        duplicateDecisions=[{"recordType": "GROUP", "recordIds": ["g1", "g2"], "decision": decision}],
    )
    assert issues_of(effective, "UNRESOLVED_DUPLICATE") == []
    # MERGE_SAME обʼєднує записи в одну групу (рішення координаторки 03.12, #198); KEEP_DISTINCT лишає два записи.
    merged = decision == "MERGE_SAME"
    assert {g.id for g in effective.groups} == ({"g1"} if merged else {"g1", "g2"})
    assert {x.id for x in effective.lessons} == {"p1", "p2", "p2b"}, "різні заняття збережено"
    assert all("UNRESOLVED_DUPLICATE" not in x.placement_reasons for x in effective.lessons)
    assert all(x.placement_status == "PLACEABLE" for x in effective.lessons)
    assert all("UNRESOLVED_DUPLICATE" not in effective.group_gaps.get(g.id, []) for g in effective.groups)
    assert all(g.status == "COMPLETE" for g in effective.groups)
    assert all(len(g.sources) == (2 if merged else 1) for g in effective.groups), "походження збережено"


def test_decision_does_not_cover_other_duplicate_pairs():
    effective = build(
        [inp(ALGEBRA), *two_files_with_group()],
        mappings=[mapping(ALGEBRA, "c1", "c2")],
        duplicateDecisions=[{"recordType": "GROUP", "recordIds": ["g1", "other"], "decision": "MERGE_SAME"}],
    )
    assert sorted(i.group_id for i in issues_of(effective, "UNRESOLVED_DUPLICATE")) == ["g1", "g2"]


def test_decision_for_lessons_does_not_resolve_group_duplicate():
    effective = build(
        [inp(ALGEBRA), *two_files_with_group()],
        mappings=[mapping(ALGEBRA, "c1", "c2")],
        duplicateDecisions=[{"recordType": "LESSON", "recordIds": ["p1", "p2"], "decision": "MERGE_SAME"}],
    )
    assert sorted(i.group_id for i in issues_of(effective, "UNRESOLVED_DUPLICATE")) == ["g1", "g2"]


@pytest.mark.parametrize("record_ids", [[], ["g1"], ["g1", "g1"]])
def test_decision_needs_two_distinct_records(record_ids):
    with pytest.raises(ValueError):
        changes(duplicateDecisions=[{"recordType": "GROUP", "recordIds": record_ids, "decision": "MERGE_SAME"}])
