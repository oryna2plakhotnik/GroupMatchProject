"""Неминучість пари за PARTIAL: звужена заборона `isInevitable = true` (issue #210; рішення Т1, 2026-12-03).

Раніше `true` вимагав `coverage = FULL`. Тепер за PARTIAL `true` / `VERIFIED_SUBSET` допустимий для пари, якщо обидва її
заняття входять до кожного вибору, обидві дисципліни враховані й не мають неперевірених груп: неперевірена група іншої
дисципліни на пару не впливає. Дисципліна без повних груп і без позначки лишається не врахованою, її лекція `true` за
PARTIAL не отримує (рішення Т1 від 02.12). За FULL правило не змінюється. БД не потрібна.
"""

import random

from analysis_examples import NeverExpires, build, lecture, practice
from analysis_invariants import permuted, run
from test_analysis_fixed_lectures_overlap import no_groups, with_second_lecture
from test_analysis_fixed_lessons import without_choice

from app.domain.analysis import analyze


def overlap_of(example, result, *labels):
    wanted = frozenset(example.lesson(label) for label in labels)
    return next(o for o in result.calendar_overlaps if frozenset(o.lesson_ids) == wanted)


# Я1 і В1 — єдині групи своїх дисциплін і перетинаються; Z1 — неперевірена група сторонньої дисципліни.
UNRELATED_UNCHECKED = build(
    "Пара єдиних груп, неперевірена група сторонньої дисципліни",
    [
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("В1", "Пн", "13:30", "14:50"),
        practice("Z1", "Чт", "15:00", "16:20", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)
# Та сама пара за повних даних.
UNRELATED_FULL = build(
    "Пара єдиних груп, повні дані",
    [practice("Я1", "Пн", "13:30", "14:50"), practice("В1", "Пн", "13:30", "14:50")],
)
# Неперевірена група Я2 у дисципліні першого заняття: вона могла б не містити Я1-заняття.
UNCHECKED_IN_FIRST = build(
    "Неперевірена група в дисципліні першого заняття",
    [
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("Я2", "Чт", "08:30", "09:50", None),
        practice("В1", "Пн", "13:30", "14:50"),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Я2",),
)
# Те саме для другого заняття: у дисципліні В є неперевірена група В2.
UNCHECKED_IN_SECOND = build(
    "Неперевірена група в дисципліні другого заняття",
    [
        practice("Я1", "Пн", "13:30", "14:50"),
        practice("В1", "Пн", "13:30", "14:50"),
        practice("В2", "Чт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("В2",),
)
# Лекція В — спільна для груп: В1 повна, В2 неперевірена. Лекція перетинає єдину групу Я1.
LECTURE_WITH_UNCHECKED_SIBLING = build(
    "Лекція дисципліни з неперевіреною сусідньою групою (#210)",
    [
        practice("Я1", "Пн", "13:30", "14:50"),
        lecture("В", "Пн", "13:30", "14:50"),
        practice("В1", "Вт", "13:30", "14:50"),
        practice("В2", "Чт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("В2",),
)
# Дисципліна В без груп і без позначки: її лекція фіксована, але дисципліна не врахована (рішення Т1 від 02.12).
UNMARKED_LECTURE_ON_SINGLE_GROUP = build(
    "Лекція дисципліни без груп і без позначки на єдину групу",
    [practice("Я1", "Пн", "13:30", "14:50"), lecture("В", "Пн", "13:30", "14:50")],
    scope="VERIFIED_SUBSET",
)
# Дисципліна В із позначкою «Немає планових занять»: врахована, її лекція обов'язкова; Z1 — стороння неповна група.
MARKED_LECTURE_ON_SINGLE_GROUP = without_choice(
    build(
        "Лекція дисципліни з позначкою на єдину групу, стороння неповна група",
        [
            practice("Я1", "Пн", "13:30", "14:50"),
            lecture("В", "Пн", "13:30", "14:50"),
            practice("Z1", "Чт", "15:00", "16:20", None),
        ],
        scope="VERIFIED_SUBSET",
        unchecked=("Z1",),
    ),
    "В",
)
# Скріншот користувача (test_analysis_forced_conflicts) із сторонньою неповною групою Z1.
FORCED_WITH_PARTIAL = build(
    "Блок і неминуча пара за часткових даних",
    [
        practice("Р1", "Пн", "15:00", "16:20"),
        practice("Р2", "Пн", "13:30", "14:50"),
        lecture("Р", "Вт", "10:00", "11:20"),
        practice("Я1", "Пн", "13:30", "14:50"),
        lecture("Я", "Пн", "11:40", "13:00"),
        practice("В1", "Пн", "15:00", "16:20"),
        lecture("В", "Пн", "13:30", "14:50"),
        practice("Z1", "Чт", "15:00", "16:20", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)

# FIXED_LECTURES (#205): дві лекції дисципліни В без груп. З позначкою «Немає планових занять» дисципліна врахована.
FIXED_LECTURES_MARKED = no_groups(
    with_second_lecture(
        build(
            "FIXED_LECTURES з позначкою за PARTIAL (#210)",
            [
                practice("Я1", "Вт", "09:00", "10:20"),
                lecture("В", "Пн", "09:00", "10:20"),
                lecture("Г", "Пн", "09:00", "10:20"),
                practice("Z1", "Чт", "15:00", "16:20", None),
            ],
            scope="VERIFIED_SUBSET",
            unchecked=("Z1",),
        ),
        "В",
        "Г",
    ),
    "В",
    data_complete=True,
)


def test_fixed_lectures_overlap_of_a_marked_discipline_is_inevitable_within_the_verified_part():
    example = FIXED_LECTURES_MARKED
    result = run(example)
    assert result.coverage == "PARTIAL"
    overlap = overlap_of(example, result, "Лекція В", "Лекція Г")
    assert overlap.kind == "FIXED_LECTURES"
    assert overlap.is_inevitable is True and overlap.proof_scope == "VERIFIED_SUBSET"


def test_pair_of_fully_checked_disciplines_is_inevitable_within_the_verified_part():
    example, result = UNRELATED_UNCHECKED, run(UNRELATED_UNCHECKED)
    assert result.coverage == "PARTIAL" and result.outcome == "NO_COMPATIBLE_SOLUTION"
    overlap = overlap_of(example, result, "Я1", "В1")
    assert overlap.is_inevitable is True and overlap.proof_scope == "VERIFIED_SUBSET"
    assert "перевіреної частини" in overlap.explanation.lower()
    assert "неперевірен" in overlap.explanation.lower()


def test_full_data_keeps_full_plan_scope():
    overlap = overlap_of(UNRELATED_FULL, run(UNRELATED_FULL), "Я1", "В1")
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"


def test_unchecked_group_in_the_discipline_of_the_first_lesson_keeps_null():
    example = UNCHECKED_IN_FIRST
    overlap = overlap_of(example, run(example), "Я1", "В1")
    assert (overlap.is_inevitable, overlap.proof_scope) == (None, None)


def test_unchecked_group_in_the_discipline_of_the_second_lesson_keeps_null():
    example = UNCHECKED_IN_SECOND
    overlap = overlap_of(example, run(example), "Я1", "В1")
    assert (overlap.is_inevitable, overlap.proof_scope) == (None, None)


def test_lecture_of_a_discipline_with_an_unchecked_group_keeps_null():
    example = LECTURE_WITH_UNCHECKED_SIBLING
    overlap = overlap_of(example, run(example), "Я1", "Лекція В")
    assert (overlap.is_inevitable, overlap.proof_scope) == (None, None)


def test_lecture_of_an_unaccounted_discipline_keeps_null():
    example = UNMARKED_LECTURE_ON_SINGLE_GROUP
    result = run(example)
    assert example.d("В") in result.scope.unaccounted_discipline_ids
    overlap = overlap_of(example, result, "Я1", "Лекція В")
    assert (overlap.is_inevitable, overlap.proof_scope) == (None, None)


def test_lecture_of_a_marked_discipline_is_inevitable_within_the_verified_part():
    example = MARKED_LECTURE_ON_SINGLE_GROUP
    result = run(example)
    assert result.coverage == "PARTIAL"
    overlap = overlap_of(example, result, "Я1", "Лекція В")
    assert overlap.is_inevitable is True and overlap.proof_scope == "VERIFIED_SUBSET"


def test_partial_never_gives_full_plan_scope():
    for example in (UNRELATED_UNCHECKED, MARKED_LECTURE_ON_SINGLE_GROUP, FORCED_WITH_PARTIAL):
        result = run(example)
        assert result.coverage == "PARTIAL"
        assert all(o.proof_scope != "FULL_PLAN" for o in result.calendar_overlaps)


def test_inevitable_pair_under_partial_is_not_repeated_in_the_forced_block():
    example, result = FORCED_WITH_PARTIAL, run(FORCED_WITH_PARTIAL)
    inevitable = overlap_of(example, result, "Я1", "Лекція В")
    assert inevitable.is_inevitable is True and inevitable.proof_scope == "VERIFIED_SUBSET"
    block = next(f for f in result.forced_conflicts if f.discipline_id == example.d("Р"))
    assert block.proof_scope == "VERIFIED_SUBSET"
    in_block = {frozenset(p) for g in block.groups for p in g.overlap_lesson_ids}
    assert frozenset(inevitable.lesson_ids) not in in_block
    for pair in in_block:
        assert next(o for o in result.calendar_overlaps if frozenset(o.lesson_ids) == pair).is_inevitable is None


def test_result_does_not_depend_on_the_order_of_the_input():
    for example in (UNRELATED_UNCHECKED, FORCED_WITH_PARTIAL):
        expected = analyze(example.snapshot, example.scope, NeverExpires()).calendar_overlaps  # type: ignore[arg-type]
        assert any(o.is_inevitable is True for o in expected)
        for seed in range(5):
            shuffled = permuted(example.snapshot, random.Random(seed))
            result = analyze(shuffled, example.scope, NeverExpires())  # type: ignore[arg-type]
            assert result.calendar_overlaps == expected
