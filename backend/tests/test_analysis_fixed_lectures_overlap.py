"""Перетин двох лекцій однієї дисципліни без груп — `kind = FIXED_LECTURES` (issue #205).

Дві лекції дисципліни, у якої немає жодної групи (фіксовані лекції, рішення Т1 02.12), обов'язкові за будь-якого
вибору, тож це реальний перетин обов'язкових занять, а не альтернатив. Раніше такий перетин мав
`ALTERNATIVE_GROUPS` і в календарі не позначався. Якщо в дисципліни є групи, лекція належить усім її групам, і перетин
двох лекцій лишається `INTERNAL_GROUP`. БД не потрібна. Назви наборів унікальні: `run()` кешує результат за назвою.
"""

import dataclasses

from analysis_examples import NeverExpires, build, lecture, practice
from analysis_invariants import check_calendar_overlaps_are_well_formed_and_complete, run

from app.domain.analysis.calendar_overlaps import calendar_overlaps
from app.domain.analysis.model import AnalysisSnapshot


def with_second_lecture(example, discipline: str, second_label: str):
    """Друга лекція дисципліни `discipline`: набір будує одну лекцію на дисципліну, тому лекцію `second_label`
    (окремої дисципліни) переносимо в `discipline` і прибираємо порожню дисципліну. Лекція входить до кожної групи
    дисципліни, як у нормалізованих даних."""
    target, source = example.d(discipline), example.d(second_label)
    snapshot = example.snapshot
    second = example.lesson(f"Лекція {second_label}")
    groups = tuple(
        dataclasses.replace(g, lesson_ids=(*g.lesson_ids, second)) if g.discipline_id == target else g
        for g in snapshot.groups
    )
    target_groups = tuple(g.id for g in groups if g.discipline_id == target)
    lessons = tuple(
        dataclasses.replace(lesson, discipline_id=target, group_ids=target_groups)
        if lesson.id == second
        else lesson
        for lesson in snapshot.lessons
    )
    disciplines = tuple(d for d in snapshot.disciplines if d.id != source)
    return dataclasses.replace(
        example, snapshot=AnalysisSnapshot(disciplines=disciplines, groups=groups, lessons=lessons)
    )


def no_groups(example, discipline: str, *, data_complete: bool):
    """Дисципліну `discipline` позначено «Немає планових занять» (`data_complete = true`) або залишено без позначки
    (`false`): групи прибрано, лекції лишилися (епік 2 §6.2)."""
    target = example.d(discipline)
    snapshot = example.snapshot
    status = "NO_SCHEDULED_CLASSES" if data_complete else "CONFIRMED"
    return dataclasses.replace(
        example,
        snapshot=AnalysisSnapshot(
            disciplines=tuple(
                dataclasses.replace(d, status=status, data_complete=data_complete) if d.id == target else d
                for d in snapshot.disciplines
            ),
            groups=tuple(g for g in snapshot.groups if g.discipline_id != target),
            lessons=tuple(
                dataclasses.replace(lesson, group_ids=()) if lesson.discipline_id == target else lesson
                for lesson in snapshot.lessons
            ),
        ),
    )


def overlap_of(example, overlaps, *labels):
    wanted = frozenset(example.lesson(label) for label in labels)
    return next(o for o in overlaps if frozenset(o.lesson_ids) == wanted)


# Лекції «В» і «Г» (Г стає другою лекцією В) збігаються; В — без груп, Я має одну групу в інший час.
_BASE_ROWS = [
    practice("Я1", "Вт", "09:00", "10:20"),
    lecture("В", "Пн", "09:00", "10:20"),
    lecture("Г", "Пн", "09:00", "10:20"),
]


def lectures_without_groups(name: str, *, data_complete: bool, scope: str = "FULL"):
    base = build(name, _BASE_ROWS, scope=scope)
    return no_groups(with_second_lecture(base, "В", "Г"), "В", data_complete=data_complete)


FULL_NO_GROUPS = lectures_without_groups("FIXED_LECTURES: лекції без груп, повні дані", data_complete=True)
PARTIAL_NO_GROUPS = lectures_without_groups(
    "FIXED_LECTURES: лекції без груп і без позначки", data_complete=False, scope="VERIFIED_SUBSET"
)
# В має групу В1: обидві лекції належать їй, перетин — внутрішня накладка групи.
WITH_GROUP = with_second_lecture(
    build(
        "FIXED_LECTURES: лекції дисципліни з групою",
        [
            practice("В1", "Вт", "09:00", "10:20"),
            lecture("В", "Пн", "09:00", "10:20"),
            lecture("Г", "Пн", "09:00", "10:20"),
        ],
    ),
    "В",
    "Г",
)


def test_two_lectures_of_a_discipline_without_groups_are_fixed_lectures_overlap():
    overlaps, complete = calendar_overlaps(FULL_NO_GROUPS.snapshot, NeverExpires())  # type: ignore[arg-type]
    assert complete is True
    overlap = overlap_of(FULL_NO_GROUPS, overlaps, "Лекція В", "Лекція Г")
    assert overlap.kind == "FIXED_LECTURES" and overlap.joint_group_ids == []
    assert overlap.is_inevitable is None and overlap.proof_scope is None  # неминучість — окремий етап
    assert "альтернатив" not in overlap.explanation.lower()
    assert "обов'язков" in overlap.explanation.lower()


def test_two_lectures_of_a_discipline_with_a_group_stay_internal_group():
    overlaps, _ = calendar_overlaps(WITH_GROUP.snapshot, NeverExpires())  # type: ignore[arg-type]
    overlap = overlap_of(WITH_GROUP, overlaps, "Лекція В", "Лекція Г")
    assert overlap.kind == "INTERNAL_GROUP" and overlap.joint_group_ids == [WITH_GROUP.g("В1")]


def test_fixed_lectures_overlap_is_inevitable_only_with_full_coverage():
    result = run(FULL_NO_GROUPS)
    assert result.coverage == "FULL"
    overlap = overlap_of(FULL_NO_GROUPS, result.calendar_overlaps, "Лекція В", "Лекція Г")
    assert overlap.kind == "FIXED_LECTURES"
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"


def test_fixed_lectures_overlap_is_not_proven_inevitable_for_partial_coverage():
    result = run(PARTIAL_NO_GROUPS)
    assert result.coverage == "PARTIAL"
    overlap = overlap_of(PARTIAL_NO_GROUPS, result.calendar_overlaps, "Лекція В", "Лекція Г")
    assert overlap.kind == "FIXED_LECTURES"
    assert overlap.is_inevitable is None and overlap.proof_scope is None


def test_fixed_lectures_overlap_is_never_marked_avoidable():
    for example in (FULL_NO_GROUPS, PARTIAL_NO_GROUPS):
        overlap = overlap_of(example, run(example).calendar_overlaps, "Лекція В", "Лекція Г")
        assert overlap.is_inevitable is not False


def test_overlap_invariants_cover_fixed_lectures():
    for example in (FULL_NO_GROUPS, PARTIAL_NO_GROUPS):
        overlaps, complete = calendar_overlaps(example.snapshot, NeverExpires())  # type: ignore[arg-type]
        assert complete is True
        check_calendar_overlaps_are_well_formed_and_complete(example, overlaps)
