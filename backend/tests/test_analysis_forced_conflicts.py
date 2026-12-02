"""Неминучий за будь-якої групи: `forcedConflicts` (рішення Т1, 2026-12-02; domain-model.md §9; api.md §8).

Дисципліна D має кілька груп, але кожна з них перетинається із заняттям, що входить до кожного вибору (лекція,
заняття єдиної групи): уникнути накладки заміною групи неможливо — можна лише обрати, з ким перетинатися. Окремі пари
лишаються `isInevitable = null`: кожну з них усувають заміною групи, але заміна створює інший перетин. БД не потрібна.
"""

import dataclasses

from analysis_examples import build, lecture, practice
from analysis_invariants import run

from app.domain.analysis.model import AnalysisSnapshot


def forced(result, example, label):
    return next((f for f in result.forced_conflicts if f.discipline_id == example.d(label)), None)


def pairs_of(block, example, group_label):
    group = next(g for g in block.groups if g.group_id == example.g(group_label))
    return {frozenset(p) for p in group.overlap_lesson_ids}


def ids(example, *labels):
    return frozenset(example.lesson(label) for label in labels)


# Скріншот користувача: Рівняння (Р1 Пн 15:00, Р2 Пн 13:30), Якісна (єдина група Я1 Пн 13:30), Big Data (лекція Пн 13:30
# і єдина група В1 Пн 15:00). Р1 перетинається з В1, Р2 — з Я1 і лекцією В: обидві групи Р мають накладку.
SCREENSHOT = build(
    "Обидві групи Р мають накладку з обов'язковим заняттям",
    [
        practice("Р1", "Пн", "15:00", "16:20"),
        practice("Р2", "Пн", "13:30", "14:50"),
        lecture("Р", "Вт", "10:00", "11:20"),
        practice("Я1", "Пн", "13:30", "14:50"),
        lecture("Я", "Пн", "11:40", "13:00"),
        practice("В1", "Пн", "15:00", "16:20"),
        lecture("В", "Пн", "13:30", "14:50"),
    ],
)
# Р1 вільна від перетинів: блоку немає (її й обирають).
ONE_FREE_GROUP = build(
    "Одна група вільна",
    [
        practice("Р1", "Ср", "15:00", "16:20"),
        practice("Р2", "Пн", "13:30", "14:50"),
        practice("Я1", "Пн", "13:30", "14:50"),
        lecture("В", "Пн", "13:30", "14:50"),
        practice("В1", "Вт", "15:00", "16:20"),
    ],
)
# Заняття дисципліни Р конфліктує з групою В, що не обов'язкова для кожного вибору (В має дві групи).
CONTEXT_NOT_FIXED = build(
    "Контекст не фіксований",
    [
        practice("Р1", "Пн", "15:00", "16:20"),
        practice("Р2", "Пн", "13:30", "14:50"),
        practice("В1", "Пн", "15:00", "16:20"),
        practice("В2", "Вт", "15:00", "16:20"),
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("Я2", "Ср", "13:30", "14:50"),
    ],
)
# Неповна група Р3 у дисципліні Р: вона могла б бути вільною від перетинів.
UNCHECKED_IN_D = build(
    "Неповна група в дисципліні блоку",
    [
        practice("Р1", "Пн", "15:00", "16:20"),
        practice("Р2", "Пн", "13:30", "14:50"),
        practice("Р3", "Чт", "08:30", "09:50", None),
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("В1", "Пн", "15:00", "16:20"),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Р3",),
)
# Неповна дисципліна Z, не пов'язана з блоком: покриття PARTIAL, але блок доведено в межах перевіреної частини.
UNRELATED_PARTIAL = build(
    "Неповна стороння дисципліна",
    [
        practice("Р1", "Пн", "15:00", "16:20"),
        practice("Р2", "Пн", "13:30", "14:50"),
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("В1", "Пн", "15:00", "16:20"),
        practice("Z1", "Чт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)


def test_every_group_blocked_by_mandatory_lessons_gives_one_block_for_the_discipline():
    result = run(SCREENSHOT)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    assert [f.discipline_id for f in result.forced_conflicts] == [SCREENSHOT.d("Р")]
    block = forced(result, SCREENSHOT, "Р")
    assert block.proof_scope == "FULL_PLAN"
    assert [g.group_id for g in block.groups] == sorted([SCREENSHOT.g("Р1"), SCREENSHOT.g("Р2")])
    assert pairs_of(block, SCREENSHOT, "Р1") == {ids(SCREENSHOT, "Р1", "В1")}
    assert pairs_of(block, SCREENSHOT, "Р2") == {ids(SCREENSHOT, "Р2", "Я1"), ids(SCREENSHOT, "Р2", "Лекція В")}
    assert "будь-якої групи" in block.explanation or "кожна група" in block.explanation.lower()


def test_pairs_of_a_block_are_real_unset_cross_discipline_overlaps():
    result = run(SCREENSHOT)
    block = forced(result, SCREENSHOT, "Р")
    overlaps = {frozenset(o.lesson_ids): o for o in result.calendar_overlaps}
    for group in block.groups:
        for pair in group.overlap_lesson_ids:
            overlap = overlaps[frozenset(pair)]
            assert overlap.kind == "CROSS_DISCIPLINE" and overlap.is_inevitable is None


def test_inevitable_pair_is_not_repeated_in_the_block():
    result = run(SCREENSHOT)
    block = forced(result, SCREENSHOT, "Р")
    inevitable = {frozenset(o.lesson_ids) for o in result.calendar_overlaps if o.is_inevitable is True}
    assert ids(SCREENSHOT, "Я1", "Лекція В") in inevitable
    in_block = {frozenset(p) for g in block.groups for p in g.overlap_lesson_ids}
    assert not in_block & inevitable


def test_no_block_when_some_group_is_free():
    result = run(ONE_FREE_GROUP)
    assert result.forced_conflicts == []


def test_no_block_when_the_conflicting_context_is_not_mandatory_for_every_selection():
    assert run(CONTEXT_NOT_FIXED).forced_conflicts == []


def test_no_block_with_a_compatible_selection():
    for example in (ONE_FREE_GROUP, CONTEXT_NOT_FIXED):
        result = run(example)
        assert result.forced_conflicts == [] or result.outcome == "NO_COMPATIBLE_SOLUTION"


def test_unchecked_group_in_the_discipline_prevents_the_claim():
    result = run(UNCHECKED_IN_D)
    assert result.coverage == "PARTIAL"
    assert result.forced_conflicts == []


def test_unrelated_partial_data_keeps_the_claim_within_the_verified_part():
    result = run(UNRELATED_PARTIAL)
    assert result.coverage == "PARTIAL"
    block = forced(result, UNRELATED_PARTIAL, "Р")
    assert block is not None and block.proof_scope == "VERIFIED_SUBSET"
    assert "перевіреної частини" in block.explanation


def test_fixed_lesson_of_a_discipline_without_group_choice_counts_as_context():
    example = SCREENSHOT
    snapshot = example.snapshot
    b = example.d("В")
    # Big Data без вибору групи: лекція й заняття групи В1 стають фіксованими, перетини ті самі.
    fixed = dataclasses.replace(
        example,
        snapshot=AnalysisSnapshot(
            disciplines=tuple(
                dataclasses.replace(d, status="NO_SCHEDULED_CLASSES", data_complete=True) if d.id == b else d
                for d in snapshot.disciplines
            ),
            groups=tuple(g for g in snapshot.groups if g.discipline_id != b),
            lessons=snapshot.lessons,
        ),
    )
    result = run(dataclasses.replace(fixed, name="Фіксований контекст"))
    block = forced(result, fixed, "Р")
    assert block is not None
    assert pairs_of(block, fixed, "Р1") == {ids(fixed, "Р1", "В1")}


def test_forced_block_implies_no_compatible_solution():
    for example in (SCREENSHOT, UNRELATED_PARTIAL):
        result = run(example)
        if result.forced_conflicts:
            assert result.outcome == "NO_COMPATIBLE_SOLUTION"
