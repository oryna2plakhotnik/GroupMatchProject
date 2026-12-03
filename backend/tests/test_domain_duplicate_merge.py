"""Обʼєднання груп за рішенням `MERGE_SAME` (Епік 4, 4.6; #198; data-model.md §7, §8 крок 4).

Чиста функція `apply_duplicate_merges(records, decisions)`: група з однаковою дисципліною й назвою з різних файлів,
яку студент визнав тією самою, стає одним записом (канонічний — перший за порядком), а його заняття — заняттями
обʼєднаної групи. Однакові практичні заняття з різних файлів зводяться в одне з двома джерелами, різні лишаються.
"""

from dataclasses import replace

from app.domain.duplicate_merge import apply_duplicate_merges
from app.domain.schedule_records import ImportedGroup, ImportedLesson, ScheduleRecords, UnresolvedRecord
from app.schemas.workspace import DuplicateDecision


def group(group_id: str, file: str, name: str = "1", discipline: str = "d1") -> ImportedGroup:
    return ImportedGroup(
        id=group_id, discipline_id=discipline, name=name, file_id=file, generation=1, location=f"{file}!{group_id}"
    )


def lesson(
    lesson_id: str,
    file: str,
    groups: tuple[str, ...],
    *,
    kind: str | None = "PRACTICE",
    day: int | None = 1,
    start: str | None = "10:00",
    end: str | None = "11:20",
    weeks: list[int] | None = None,
    room: str | None = "1-101",
) -> ImportedLesson:
    return ImportedLesson(
        id=lesson_id,
        discipline_id="d1",
        type=kind,
        group_record_ids=groups,
        day=day,
        start_time=start,
        end_time=end,
        weeks=[2, 3] if weeks is None and day is not None else weeks,
        room=room,
        teacher=None,
        file_id=file,
        generation=1,
        location=f"{file}!{lesson_id}",
        period_confirmed=True,
    )


def merge(*ids: str, decision: str = "MERGE_SAME", record_type: str = "GROUP") -> DuplicateDecision:
    return DuplicateDecision(record_type=record_type, record_ids=list(ids), decision=decision)  # type: ignore[arg-type]


def two_files() -> ScheduleRecords:
    return ScheduleRecords(groups=[group("a", "f1"), group("b", "f2")])


def test_two_records_become_one_group_with_the_first_as_canonical():
    result = apply_duplicate_merges(two_files(), [merge("a", "b")])

    assert [g.id for g in result.groups] == ["a"]
    assert [g.id for g in result.groups[0].also_from] == ["b"]
    assert result.group_merges == {"b": "a"}


def test_order_of_record_ids_in_decision_does_not_choose_the_canonical_group():
    result = apply_duplicate_merges(two_files(), [merge("b", "a")])

    assert [g.id for g in result.groups] == ["a"]
    assert result.group_merges == {"b": "a"}


def test_cluster_of_three_becomes_one_group():
    records = ScheduleRecords(groups=[group("a", "f1"), group("b", "f2"), group("c", "f3")])

    result = apply_duplicate_merges(records, [merge("a", "b", "c")])

    assert [g.id for g in result.groups] == ["a"]
    assert {g.id for g in result.groups[0].also_from} == {"b", "c"}
    assert result.group_merges == {"b": "a", "c": "a"}


def test_other_groups_and_disciplines_are_untouched():
    records = ScheduleRecords(
        groups=[group("a", "f1"), group("x", "f1", name="2"), group("b", "f2"), group("y", "f2", discipline="d2")]
    )

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [g.id for g in result.groups] == ["a", "x", "y"]


def test_lessons_of_all_records_belong_to_the_merged_group():
    records = two_files()
    records.lessons = [lesson("la", "f1", ("a",), day=1), lesson("lb", "f2", ("b",), day=2)]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [(x.id, x.group_record_ids) for x in result.lessons] == [("la", ("a",)), ("lb", ("a",))]


def test_identical_practical_lessons_from_different_files_become_one_with_both_sources():
    records = two_files()
    records.lessons = [lesson("la", "f1", ("a",)), lesson("lb", "f2", ("b",))]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [x.id for x in result.lessons] == ["la"]
    assert [x.id for x in result.lessons[0].also_from] == ["lb"]
    assert result.lessons[0].group_record_ids == ("a",)


def test_practical_lessons_that_differ_in_any_field_are_kept():
    for change in ({"day": 2}, {"start": "09:00"}, {"end": "12:00"}, {"weeks": [4]}, {"room": "2-202"}):
        records = two_files()
        records.lessons = [lesson("la", "f1", ("a",)), lesson("lb", "f2", ("b",), **change)]  # type: ignore[arg-type]

        result = apply_duplicate_merges(records, [merge("a", "b")])

        assert [x.id for x in result.lessons] == ["la", "lb"], change


def test_practical_lessons_with_different_period_confirmation_are_kept():
    records = two_files()
    records.lessons = [lesson("la", "f1", ("a",)), replace(lesson("lb", "f2", ("b",)), period_confirmed=False)]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [x.id for x in result.lessons] == ["la", "lb"]


def test_practical_lessons_with_different_teachers_are_kept():
    records = two_files()
    records.lessons = [
        replace(lesson("la", "f1", ("a",)), teacher="Тестенко А.Б."),
        replace(lesson("lb", "f2", ("b",)), teacher="Іваненко П.Р."),
    ]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [x.id for x in result.lessons] == ["la", "lb"]


def test_lessons_with_unknown_slot_are_never_collapsed():
    for unknown in ({"day": None}, {"start": None}, {"end": None}):
        records = two_files()
        records.lessons = [
            lesson("la", "f1", ("a",), **unknown),  # type: ignore[arg-type]
            lesson("lb", "f2", ("b",), **unknown),  # type: ignore[arg-type]
        ]

        result = apply_duplicate_merges(records, [merge("a", "b")])

        assert [x.id for x in result.lessons] == ["la", "lb"], unknown


def test_lessons_with_unknown_weeks_are_never_collapsed():
    records = two_files()
    first = replace(lesson("la", "f1", ("a",)), weeks=None)
    second = replace(lesson("lb", "f2", ("b",)), weeks=None)
    records.lessons = [first, second]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [x.id for x in result.lessons] == ["la", "lb"]


def test_lectures_are_not_collapsed():
    records = two_files()
    records.lessons = [lesson("la", "f1", (), kind="LECTURE"), lesson("lb", "f2", (), kind="LECTURE")]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert [x.id for x in result.lessons] == ["la", "lb"]


def test_a_practical_lesson_shared_by_both_records_keeps_one_group_id():
    records = two_files()
    records.lessons = [lesson("l", "f1", ("a", "b"))]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert result.lessons[0].group_record_ids == ("a",)


def test_unresolved_records_point_to_the_canonical_group():
    records = two_files()
    records.unresolved = [
        UnresolvedRecord(
            id="u", file_id="f2", discipline_id="d1", group_ids=["b"], location="f2!u", code="X", message="m"
        )
    ]

    result = apply_duplicate_merges(records, [merge("a", "b")])

    assert result.unresolved[0].group_ids == ["a"]


def test_keep_distinct_and_lesson_decisions_change_nothing():
    for decision in (merge("a", "b", decision="KEEP_DISTINCT"), merge("la", "lb", record_type="LESSON")):
        records = two_files()
        records.lessons = [lesson("la", "f1", ("a",)), lesson("lb", "f2", ("b",))]

        result = apply_duplicate_merges(records, [decision])

        assert [g.id for g in result.groups] == ["a", "b"]
        assert [x.id for x in result.lessons] == ["la", "lb"]
        assert result.group_merges == {}


def test_records_that_stopped_being_duplicates_are_not_merged():
    renamed = ScheduleRecords(groups=[group("a", "f1"), group("b", "f2", name="2")])
    same_file = ScheduleRecords(groups=[group("a", "f1"), group("b", "f1")])
    other_discipline = ScheduleRecords(groups=[group("a", "f1"), group("b", "f2", discipline="d2")])
    only_one_left = ScheduleRecords(groups=[group("a", "f1")])  # другий запис видалено

    for records in (renamed, same_file, other_discipline, only_one_left):
        result = apply_duplicate_merges(records, [merge("a", "b")])

        assert [g.id for g in result.groups] == [g.id for g in records.groups]
        assert result.group_merges == {}


def test_without_decisions_records_are_returned_unchanged():
    records = two_files()

    assert apply_duplicate_merges(records, []) is records
