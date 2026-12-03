"""Однакові спільні лекції з різних розкладів зливаються автоматично (Епік 4, §14 п. 24; #198).

`collapse_identical_lectures(records)`: лекції однієї дисципліни з різних файлів, що збігаються за всіма полями (день,
початок, кінець, тижні, аудиторія, викладач), стають однією з джерелами всіх файлів; будь-яка відмінність лишає
обидві; невідомі день, час чи тижні заняття не зводять. Практичні заняття ця функція не чіпає.
"""

from dataclasses import replace

from app.domain.duplicate_merge import collapse_identical_lectures
from app.domain.schedule_records import ImportedLesson, ScheduleRecords


def lecture(
    lesson_id: str,
    file: str,
    *,
    discipline: str = "d1",
    kind: str | None = "LECTURE",
    day: int | None = 5,
    start: str | None = "08:30",
    end: str | None = "09:50",
    weeks: list[int] | None = None,
    room: str | None = "1-313",
    teacher: str | None = "Тестенко А.Б.",
) -> ImportedLesson:
    return ImportedLesson(
        id=lesson_id,
        discipline_id=discipline,
        type=kind,
        group_record_ids=(),
        day=day,
        start_time=start,
        end_time=end,
        weeks=[1, 2, 3, 5] if weeks is None else weeks,
        room=room,
        teacher=teacher,
        file_id=file,
        generation=1,
        location=f"{file}!{lesson_id}",
        period_confirmed=True,
    )


def collapse(*lessons: ImportedLesson) -> ScheduleRecords:
    return collapse_identical_lectures(ScheduleRecords(lessons=list(lessons)))


def test_identical_lectures_from_two_files_become_one_with_both_sources():
    result = collapse(lecture("a", "f1"), lecture("b", "f2"))

    assert [x.id for x in result.lessons] == ["a"]
    assert [x.id for x in result.lessons[0].also_from] == ["b"]


def test_identical_lectures_from_three_files_become_one():
    result = collapse(lecture("a", "f1"), lecture("b", "f2"), lecture("c", "f3"))

    assert [x.id for x in result.lessons] == ["a"]
    assert [x.id for x in result.lessons[0].also_from] == ["b", "c"]


def test_the_order_of_weeks_does_not_matter():
    result = collapse(lecture("a", "f1", weeks=[5, 1, 3]), lecture("b", "f2", weeks=[1, 3, 5]))

    assert [x.id for x in result.lessons] == ["a"]


def test_a_difference_in_any_field_keeps_both_lectures():
    changes = (
        {"day": 4},
        {"start": "09:00"},
        {"end": "10:00"},
        {"weeks": [1, 2, 3]},
        {"room": "2-202"},
        {"room": None},
        {"teacher": "Іваненко П.Р."},
        {"teacher": None},
    )
    for change in changes:
        result = collapse(lecture("a", "f1"), lecture("b", "f2", **change))  # type: ignore[arg-type]

        assert [x.id for x in result.lessons] == ["a", "b"], change


def test_lectures_with_unknown_day_time_or_weeks_are_never_collapsed():
    for unknown in ({"day": None}, {"start": None}, {"end": None}):
        result = collapse(lecture("a", "f1", **unknown), lecture("b", "f2", **unknown))  # type: ignore[arg-type]

        assert [x.id for x in result.lessons] == ["a", "b"], unknown
    no_weeks = collapse(replace(lecture("a", "f1"), weeks=None), replace(lecture("b", "f2"), weeks=None))
    assert [x.id for x in no_weeks.lessons] == ["a", "b"]


def test_lectures_with_different_period_confirmation_are_not_collapsed():
    result = collapse(lecture("a", "f1"), replace(lecture("b", "f2"), period_confirmed=False))

    assert [x.id for x in result.lessons] == ["a", "b"]


def test_lectures_of_the_same_file_are_not_collapsed():
    result = collapse(lecture("a", "f1"), lecture("b", "f1"))

    assert [x.id for x in result.lessons] == ["a", "b"]


def test_lectures_of_different_disciplines_are_not_collapsed():
    result = collapse(lecture("a", "f1"), lecture("b", "f2", discipline="d2"))

    assert [x.id for x in result.lessons] == ["a", "b"]


def test_practical_lessons_are_left_alone():
    practice_a = replace(lecture("a", "f1", kind="PRACTICE"), group_record_ids=("g",))
    practice_b = replace(lecture("b", "f2", kind="PRACTICE"), group_record_ids=("g",))

    result = collapse(practice_a, practice_b)

    assert [x.id for x in result.lessons] == ["a", "b"]


def test_records_without_lectures_are_returned_unchanged():
    records = ScheduleRecords(lessons=[lecture("a", "f1", kind="PRACTICE")])

    assert collapse_identical_lectures(records) is records
