"""Неминучий за будь-якої групи: `forcedConflicts` (рішення Т1, 2026-12-02; domain-model.md §9; api.md §8).

Дисципліна D має кілька груп, але кожна з них перетинається із заняттям, що входить до кожного вибору (лекція,
заняття єдиної групи): уникнути накладки заміною групи неможливо — можна лише обрати, з ким перетинатися. Окремі пари
лишаються `isInevitable = null`: кожну з них усувають заміною групи, але заміна створює інший перетин. БД не потрібна.
"""

import dataclasses
import random

from analysis_examples import ExpiredNow, NeverExpires, build, lecture, practice
from analysis_invariants import permuted, run

from app.domain.analysis import analyze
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
    # Контекст не фіксований: спільне рішення є (Р1 + В2 + Я1), блоку немає.
    result = run(CONTEXT_NOT_FIXED)
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND"
    assert result.forced_conflicts == []


def test_free_group_gives_no_block_even_without_a_compatible_selection():
    # Р1 вільна від перетинів, але Я1 і лекція В перетинаються неминуче: спільного рішення немає, блоку для Р теж.
    result = run(ONE_FREE_GROUP)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    assert result.forced_conflicts == []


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


def marked_no_choice(example, label):
    """Дисципліну позначено «Немає планових занять»; її групи й заняття лишаються (епік 2 §6.2)."""
    snapshot = example.snapshot
    target = example.d(label)
    return dataclasses.replace(
        example,
        name=f"{example.name} ({label}: немає планових занять)",  # `run` кешує результат за назвою набору
        snapshot=AnalysisSnapshot(
            disciplines=tuple(
                dataclasses.replace(d, status="NO_SCHEDULED_CLASSES", data_complete=True) if d.id == target else d
                for d in snapshot.disciplines
            ),
            groups=snapshot.groups,
            lessons=snapshot.lessons,
        ),
    )


# Рішення Т1 (рев'ю PR #202, К1): фіксовані лише лекції дисципліни без вибору групи; практична її групи В1 — ні.
FIXED_LECTURE_BLOCKS_BOTH_GROUPS = build(
    "Фіксована лекція перетинає обидві групи Р",
    [
        practice("Р1", "Пн", "13:30", "14:50"),
        practice("Р2", "Пн", "13:30", "14:50"),
        practice("Я1", "Ср", "09:00", "10:20"),
        practice("В1", "Вт", "09:00", "10:20"),
        lecture("В", "Пн", "13:30", "14:50"),
    ],
)


def test_fixed_lecture_of_a_discipline_without_group_choice_counts_as_context():
    example = marked_no_choice(FIXED_LECTURE_BLOCKS_BOTH_GROUPS, "В")
    result = run(example)
    block = forced(result, example, "Р")
    assert block is not None
    assert pairs_of(block, example, "Р1") == {ids(example, "Р1", "Лекція В")}
    assert pairs_of(block, example, "Р2") == {ids(example, "Р2", "Лекція В")}


def test_practice_of_a_kept_group_of_a_discipline_without_group_choice_is_not_context():
    # Р1 перетинається лише з практичною В1: В1 не фіксована, тож Р1 вільна й блоку немає.
    example = marked_no_choice(SCREENSHOT, "В")
    result = run(example)
    assert forced(result, example, "Р") is None


def test_forced_block_implies_no_compatible_solution():
    for example in (SCREENSHOT, UNRELATED_PARTIAL):
        result = run(example)
        if result.forced_conflicts:
            assert result.outcome == "NO_COMPATIBLE_SOLUTION"


# --- рев'ю PR #202 (В3): таймаут, недолічений огляд, детермінізм, три й більше груп ---------------------------------


class ExpiresAfter:
    """Бюджет спливає після `n` перевірок: перебір `n` зачіпає кожен етап обчислення (пошук, огляд перетинів)."""

    def __init__(self, n: int):
        self._left = n

    def expired(self) -> bool:
        if self._left <= 0:
            return True
        self._left -= 1
        return False


# Три групи Р, кожна перетинається з обов'язковим заняттям: Р1 і Р3 — з лекцією В, Р2 — з єдиною групою Я1.
THREE_BLOCKED_GROUPS = build(
    "Три групи Р, кожна з накладкою",
    [
        practice("Р1", "Пн", "13:30", "14:50"),
        practice("Р2", "Вт", "09:00", "10:20"),
        practice("Р3", "Пн", "13:30", "14:50"),
        practice("Я1", "Вт", "09:00", "10:20"),
        lecture("В", "Пн", "13:30", "14:50"),
        practice("В1", "Ср", "09:00", "10:20"),
    ],
)


def test_already_expired_budget_gives_no_forced_conflicts():
    result = analyze(SCREENSHOT.snapshot, SCREENSHOT.scope, ExpiredNow())
    assert result.timed_out is True
    assert result.forced_conflicts == []
    assert result.classification_complete is False


def test_forced_conflicts_are_published_only_after_a_finished_overview_at_any_budget():
    full = analyze(SCREENSHOT.snapshot, SCREENSHOT.scope, NeverExpires())
    assert full.forced_conflicts
    finished = 0
    for n in range(0, 400):
        result = analyze(SCREENSHOT.snapshot, SCREENSHOT.scope, ExpiresAfter(n))
        if result.timed_out:
            # Недолічений огляд перетинів не доводить відсутності перетину: блок не будується.
            assert result.forced_conflicts == []
        else:
            finished += 1
            assert result.overlap_overview_complete is True
            assert result.forced_conflicts == full.forced_conflicts
    assert 0 < finished < 400, "перебір має зачепити і недолічені, і завершені запуски"


def test_three_groups_are_all_listed_in_the_block():
    result = run(THREE_BLOCKED_GROUPS)
    block = forced(result, THREE_BLOCKED_GROUPS, "Р")
    assert block is not None
    assert [g.group_id for g in block.groups] == sorted(THREE_BLOCKED_GROUPS.g(x) for x in ("Р1", "Р2", "Р3"))
    assert pairs_of(block, THREE_BLOCKED_GROUPS, "Р1") == {ids(THREE_BLOCKED_GROUPS, "Р1", "Лекція В")}
    assert pairs_of(block, THREE_BLOCKED_GROUPS, "Р2") == {ids(THREE_BLOCKED_GROUPS, "Р2", "Я1")}
    assert pairs_of(block, THREE_BLOCKED_GROUPS, "Р3") == {ids(THREE_BLOCKED_GROUPS, "Р3", "Лекція В")}


def test_one_free_group_among_three_prevents_the_block():
    example = build(
        "Три групи Р, одна вільна",
        [
            practice("Р1", "Пн", "13:30", "14:50"),
            practice("Р2", "Вт", "09:00", "10:20"),
            practice("Р3", "Чт", "09:00", "10:20"),
            practice("Я1", "Вт", "09:00", "10:20"),
            lecture("В", "Пн", "13:30", "14:50"),
            practice("В1", "Ср", "09:00", "10:20"),
        ],
    )
    assert run(example).forced_conflicts == []


def test_block_does_not_depend_on_the_order_of_the_input():
    for example in (SCREENSHOT, THREE_BLOCKED_GROUPS):
        expected = analyze(example.snapshot, example.scope, NeverExpires()).forced_conflicts
        assert expected
        for seed in range(5):
            shuffled = permuted(example.snapshot, random.Random(seed))
            result = analyze(shuffled, example.scope, NeverExpires())
            assert result.forced_conflicts == expected  # порядок груп і overlapLessonIds детермінований
