"""Склад групи для скидання підтвердження при зміні зіставлення (Епік 4, #198; domain-model.md §3.4).

`groups_with_changed_composition(before, after)`: групи, що є в обох ефективних входах і мають інший склад: інші
записи-джерела групи, інші заняття чи інші записи-джерела заняття. Нові й зниклі групи, а також групи без змін
не рахуються.
"""

from app.domain.effective import EffectiveInput, Group, Lesson, SourceRef, groups_with_changed_composition


def source(record: str, file: str = "f1") -> SourceRef:
    return SourceRef(file_id=file, generation=1, record_id=record, location="")


def lesson(lesson_id: str, *sources: SourceRef, group_ids: tuple[str, ...] = ("g1",)) -> Lesson:
    return Lesson(
        id=lesson_id,
        discipline_id="d1",
        type="PRACTICE",
        group_ids=list(group_ids),
        day=1,
        start_time="10:00",
        end_time="11:20",
        weeks=[1],
        room=None,
        teacher=None,
        added_manually=False,
        sources=list(sources),
    )


def group(group_id: str, lesson_ids: list[str], *sources: SourceRef, discipline: str = "d1") -> Group:
    return Group(
        id=group_id,
        discipline_id=discipline,
        name=group_id,
        added_manually=False,
        lesson_ids=lesson_ids,
        sources=list(sources),
    )


def effective(groups: list[Group], lessons: list[Lesson]) -> EffectiveInput:
    return EffectiveInput(
        disciplines=[], groups=groups, lessons=lessons, issues=[], readiness="PARTIAL", effective_week_count=15
    )


def base() -> EffectiveInput:
    return effective([group("g1", ["l1"], source("g1"))], [lesson("l1", source("l1"))])


def test_identical_inputs_have_no_changed_groups():
    assert groups_with_changed_composition(base(), base()) == set()


def test_a_new_lesson_changes_the_group():
    after = effective(
        [group("g1", ["l1", "l2"], source("g1"))], [lesson("l1", source("l1")), lesson("l2", source("l2", "f2"))]
    )

    assert groups_with_changed_composition(base(), after) == {"g1"}


def test_a_lost_lesson_changes_the_group():
    before = effective(
        [group("g1", ["l1", "l2"], source("g1"))], [lesson("l1", source("l1")), lesson("l2", source("l2", "f2"))]
    )

    assert groups_with_changed_composition(before, base()) == {"g1"}


def test_a_merged_group_that_loses_a_source_changes():
    before = effective([group("g1", ["l1"], source("g1"), source("g2", "f2"))], [lesson("l1", source("l1"))])

    assert groups_with_changed_composition(before, base()) == {"g1"}


def test_a_lesson_that_loses_a_source_changes_its_group():
    before = effective([group("g1", ["l1"], source("g1"))], [lesson("l1", source("l1"), source("l1b", "f2"))])

    assert groups_with_changed_composition(before, base()) == {"g1"}


def test_new_and_gone_groups_are_not_counted():
    after = effective(
        [group("g1", ["l1"], source("g1")), group("g9", [], source("g9", "f2"))], [lesson("l1", source("l1"))]
    )
    gone = effective([group("g8", [], source("g8"))], [])

    assert groups_with_changed_composition(base(), after) == set()
    assert groups_with_changed_composition(gone, base()) == set()


def test_only_the_changed_group_is_returned():
    two = effective(
        [group("g1", ["l1"], source("g1")), group("g2", ["l2"], source("g2"), discipline="d2")],
        [lesson("l1", source("l1")), lesson("l2", source("l2"), group_ids=("g2",))],
    )
    changed = effective(
        [group("g1", ["l1"], source("g1")), group("g2", ["l2", "l3"], source("g2"), discipline="d2")],
        [lesson("l1", source("l1")), lesson("l2", source("l2"), group_ids=("g2",)), lesson("l3", source("l3"))],
    )

    assert groups_with_changed_composition(two, changed) == {"g2"}


def test_the_order_of_lessons_and_sources_does_not_matter():
    before = effective(
        [group("g1", ["l1", "l2"], source("g1"), source("g2", "f2"))],
        [lesson("l1", source("l1")), lesson("l2", source("l2", "f2"))],
    )
    after = effective(
        [group("g1", ["l2", "l1"], source("g2", "f2"), source("g1"))],
        [lesson("l2", source("l2", "f2")), lesson("l1", source("l1"))],
    )

    assert groups_with_changed_composition(before, after) == set()
