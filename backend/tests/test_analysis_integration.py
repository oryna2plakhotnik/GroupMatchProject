"""Зібраний `analyze()`: категорії (3.4), перетини (3.3), П-1 і неминучість (3.5) разом (Епік 3 §6.3, §11.3, §12).

БД не потрібна. Тут лише те, що неможливо перевірити в одній частині: `analyze()` має зібрати `calendarOverlaps`
(`overlapOverviewComplete = true`, збіг із `calendar_overlaps`), а неминучість і попередження — спиратися на ці
перетини. Зеленіє, коли `analyze()` оркеструє всі частини (приймання 3.8).
Після фіксації не змінюється (docs/epics/README.md §6).
"""

import pytest
from analysis_examples import (
    ALL_EXAMPLES,
    ALTERNATIVES,
    D1,
    D1_CHANGED,
    D2_1,
    D2_2,
    D3_1,
    D3_2,
    D4_BEFORE,
    INTERNAL,
    MIXED,
    Example,
    NeverExpires,
)
from analysis_invariants import (
    check_inevitability_rules_and_proofs,
    check_internal_group_conflict_warning,
    check_overlap_overview_flag,
    run,
    warning_ids,
)

from app.domain.analysis import analyze
from app.domain.analysis.calendar_overlaps import calendar_overlaps


@pytest.fixture(params=ALL_EXAMPLES, ids=lambda e: e.name)
def case(request):
    example: Example = request.param
    return example, run(example)


def test_overlap_overview_is_complete_without_warning(case):
    check_overlap_overview_flag(*case)


def geometry(overlap) -> tuple:
    """Усе, що визначає 3.3: пара, вид, спільні групи, вікно й тижні (без неминучості, яку додає 3.5)."""
    return (
        overlap.lesson_ids,
        overlap.kind,
        overlap.joint_group_ids,
        overlap.day,
        overlap.overlap_start_time,
        overlap.overlap_end_time,
        overlap.weeks,
    )


def test_analyze_returns_exactly_the_calendar_overlaps_of_the_snapshot(case):
    example, result = case
    expected, complete = calendar_overlaps(example.snapshot, NeverExpires())  # type: ignore[arg-type]
    assert complete is True
    assert [geometry(o) for o in result.calendar_overlaps] == [geometry(o) for o in expected]


def test_invariant_inevitability_rules_and_proofs(case):
    check_inevitability_rules_and_proofs(*case)


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2, INTERNAL, ALTERNATIVES], ids=lambda e: e.name)
def test_overlaps_of_a_full_example_with_a_solution_are_never_inevitable(example):
    """Наявність спільного рішення сумісна з видимими перетинами: жоден з них не доведено неминучим."""
    result = run(example)
    assert result.calendar_overlaps
    assert all(o.is_inevitable is not True for o in result.calendar_overlaps)


def test_d1_changed_overlap_b2_with_lecture_is_not_inevitable():
    result = run(D1_CHANGED)
    overlaps = {frozenset(o.lesson_ids): o for o in result.calendar_overlaps}
    pair = frozenset(D1_CHANGED.lesson(label) for label in ("Б2", "Лекція А"))
    assert overlaps[pair].is_inevitable is not True  # сумісний вибір існує через Б1


def test_warning_check_internal_group_conflict():
    assert warning_ids(run(INTERNAL), "CHECK_INTERNAL_GROUP_CONFLICT") == {INTERNAL.d("К")}
    assert warning_ids(run(ALTERNATIVES), "CHECK_INTERNAL_GROUP_CONFLICT") is None
    assert warning_ids(run(D1), "CHECK_INTERNAL_GROUP_CONFLICT") is None


def test_invariant_internal_group_conflict_warning_follows_internal_overlaps(case):
    check_internal_group_conflict_warning(*case)


@pytest.mark.parametrize("example", [D1, D2_1, D2_2, D3_1, D3_2, D4_BEFORE, MIXED], ids=lambda e: e.name)
def test_overlaps_are_identical_between_two_runs(example):
    first = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    second = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert [o.model_dump() for o in first.calendar_overlaps] == [o.model_dump() for o in second.calendar_overlaps]
