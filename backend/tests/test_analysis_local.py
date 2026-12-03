"""Немає спільного рішення: локальне правило П-1 і неминучість перетинів (Епік 3, частина 3.5).

Джерела: requirements.md §6.4, §6.5, §6.8, П-1; domain-model.md §7, §9; api.md §8.

БД не потрібна. Набори D3.1, D3.2, D5.1, D5.3 і «Немає рішення в перевіреній частині» через `analyze()`. Файл
потребує 3.3 і 3.4 в `analyze()` (перетини для `isInevitable`, категорії для порівняння), як у §6.5 «3.3 — для
`isInevitable` пар». Геометрію перетину (вікно, `kind`, повноту огляду) перевіряє `test_analysis_calendar_overlaps.py`.
Після фіксації не змінюється (docs/epics/README.md §6).
"""

import random

import pytest
from analysis_examples import (
    D3_1,
    D3_2,
    D5_1,
    D5_3,
    NO_SOLUTION_EXAMPLES,
    PARTIAL_NO_SOLUTION,
    Example,
    NeverExpires,
    canonical_result,
    categories_and_compatibility,
)
from analysis_invariants import (
    check_catalog_overview,
    check_contexts_and_packages,
    check_discipline_and_group_consistency,
    check_no_internal_selection_or_example_plan,
    check_scope,
    check_state_and_outcome,
    check_warnings,
    permuted,
    run,
    warning_ids,
)

from app.domain.analysis import analyze


def discipline(result, example: Example, name: str):
    return next(d for d in result.discipline_analysis if d.discipline_id == example.d(name))


def group(result, example: Example, name: str):
    return next(g for g in result.group_categories if g.group_id == example.g(name))


def overlaps_by_pair(result) -> dict[frozenset[str], object]:
    pairs = {frozenset(o.lesson_ids): o for o in result.calendar_overlaps}
    assert len(pairs) == len(result.calendar_overlaps), "пара занять не повторюється"
    return pairs


def lesson_pair(example: Example, *labels: str) -> frozenset[str]:
    return frozenset(example.lesson(label) for label in labels)


def assert_header(result, outcome: str, coverage: str) -> None:
    assert result.outcome == outcome
    assert result.coverage == coverage
    assert result.classification_complete is True
    assert result.timed_out is False


def assert_disciplines(result, example: Example, expected: dict[str, tuple[str, str | None]]) -> None:
    """{дисципліна: (classificationMode, category)}."""
    for name, (mode, category) in expected.items():
        analysis = discipline(result, example, name)
        assert (analysis.classification_mode, analysis.category) == (mode, category), name


def assert_compat(result, example: Example, feasible: list[str], not_feasible: list[str]) -> None:
    for name in feasible:
        assert group(result, example, name).compatibility == "FEASIBLE", name
    for name in not_feasible:
        assert group(result, example, name).compatibility == "NOT_FEASIBLE", name


# --- D3.1, D3.2 (немає спільного рішення, П-1) -----------------------------------------------------


@pytest.mark.parametrize("example", [D3_1, D3_2], ids=lambda e: e.name)
def test_d3_local_categories_p1(example):
    result = run(example)
    assert_header(result, "NO_COMPATIBLE_SOLUTION", "FULL")
    assert_disciplines(
        result,
        example,
        {
            "А": ("LOCAL", "NO_CONFLICT_FREE_GROUP"),
            "Б": ("LOCAL", "NO_CONFLICT_FREE_GROUP"),
            "В": ("LOCAL", "INDEPENDENT"),
            "Е": ("LOCAL", "ONLY_COMPATIBLE"),
        },
    )
    assert_compat(result, example, ["В1", "В2", "Е1"], ["А1", "Б1"])
    assert discipline(result, example, "А").admissible_group_count == 0
    assert discipline(result, example, "Б").admissible_group_count == 0
    assert result.linked_packages == []


@pytest.mark.parametrize("example", [D3_1, D3_2], ids=lambda e: e.name)
def test_d3_replacement_v1_v2_does_not_remove_the_remaining_conflict(example):
    result = run(example)
    singles = [group(result, example, n) for n in ("В1", "В2")]
    assert [s.replacement_type for s in singles].count("SINGLE") >= 1
    assert all(s.replacement_type != "LINKED" for s in singles)
    for analysis in singles:
        if analysis.replacement_type != "SINGLE":
            continue
        context = analysis.single_replacement
        assert context.mode == "LOCAL"
        assert {(c.discipline_id, c.group_id) for c in context.conditions} == {
            (example.d("А"), example.g("А1")),
            (example.d("Б"), example.g("Б1")),
            (example.d("Е"), example.g("Е1")),
        }, "умови — усі незмінювані враховані дисципліни; конфлікт А–Б лишається за межами заміни"


def test_d3_1_practice_overlap_is_inevitable_for_the_pair():
    result = run(D3_1)
    overlap = overlaps_by_pair(result)[lesson_pair(D3_1, "А1", "Б1")]
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"


def test_d3_2_lecture_overlap_is_inevitable_and_lectures_get_no_group_categories():
    result = run(D3_2)
    overlap = overlaps_by_pair(result)[lesson_pair(D3_2, "Лекція А", "Лекція Б")]
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"
    assert {g.group_id for g in result.group_categories} == {D3_2.g(n) for n in ("А1", "Б1", "В1", "В2", "Е1")}, (
        "лекції не отримують категорій вибору групи"
    )


# --- D5.1, D5.3 ------------------------------------------------------------------------------------


@pytest.mark.parametrize("example", [D5_1, D5_3], ids=lambda e: e.name)
def test_d5_inevitable_overlap_without_compatible_selection(example):
    result = run(example)
    assert_header(result, "NO_COMPATIBLE_SOLUTION", "FULL")
    assert_disciplines(
        result,
        example,
        {"X": ("LOCAL", "NO_CONFLICT_FREE_GROUP"), "Y": ("LOCAL", "NO_CONFLICT_FREE_GROUP")},
    )
    assert_compat(result, example, [], ["X1", "Y1"])
    overlap = overlaps_by_pair(result)[lesson_pair(example, "X1", "Y1")]
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"


# --- Часткові дані без рішення ---------------------------------------------------------------------


def test_no_solution_in_verified_part_never_claims_proof_for_the_whole_plan():
    """Рішення Т1, 23.11: NO_COMPATIBLE_SOLUTION за PARTIAL = «немає в перевіреній частині»."""
    result = run(PARTIAL_NO_SOLUTION)
    assert_header(result, "NO_COMPATIBLE_SOLUTION", "PARTIAL")
    assert_disciplines(
        result,
        PARTIAL_NO_SOLUTION,
        {"X": ("LOCAL", "NO_CONFLICT_FREE_GROUP"), "Y": ("LOCAL", "NO_CONFLICT_FREE_GROUP")},
    )
    assert group(result, PARTIAL_NO_SOLUTION, "Z1").compatibility == "UNCHECKED"
    assert result.scope.unaccounted_discipline_ids == [PARTIAL_NO_SOLUTION.d("Z")]
    assert result.scope.unchecked_group_ids == [PARTIAL_NO_SOLUTION.g("Z1")]
    overlap = overlaps_by_pair(result)[lesson_pair(PARTIAL_NO_SOLUTION, "X1", "Y1")]
    # X1 і Y1 — єдині групи повністю перевірених дисциплін; Z стороння (#210): `true` лише для перевіреної частини.
    assert overlap.is_inevitable is True
    assert overlap.proof_scope == "VERIFIED_SUBSET"
    assert result.registration_guide == []


# --- Попередження (рішення Т1, 23.11; api.md §8 «ResultWarning») ----------------------------------


def test_warnings_for_local_classification_without_solution():
    result = run(D3_1)
    assert warning_ids(result, "LOCAL_CLASSIFICATION") == {D3_1.d(n) for n in ("А", "Б", "В", "Е")}
    for code in ("PARTIAL_DATA", "NO_SOLUTION_IN_SCOPE", "TIME_LIMIT", "OVERLAP_OVERVIEW_NOT_FINISHED"):
        assert warning_ids(result, code) is None, code


def test_warnings_for_no_solution_in_partial_scope():
    result = run(PARTIAL_NO_SOLUTION)
    assert warning_ids(result, "NO_SOLUTION_IN_SCOPE") is not None
    assert PARTIAL_NO_SOLUTION.d("Z") in (warning_ids(result, "PARTIAL_DATA") or set())
    assert warning_ids(result, "LOCAL_CLASSIFICATION") is not None


def test_warning_single_replacements_not_composable_is_absent_for_local_example():
    assert warning_ids(run(D3_1), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None


# --- Інваріанти для кожного результату без спільного рішення (Епік 3 §11.3) ------------------------


@pytest.fixture(params=NO_SOLUTION_EXAMPLES, ids=lambda e: e.name)
def case(request):
    example: Example = request.param
    return example, run(example)


def test_invariant_state_and_outcome_match_bruteforce(case):
    check_state_and_outcome(*case)


def test_invariant_scope_matches_data(case):
    check_scope(*case)


def test_invariant_catalog_overview_covers_every_group_once(case):
    check_catalog_overview(*case)


def test_invariant_discipline_and_group_consistency(case):
    check_discipline_and_group_consistency(*case)


def test_invariant_contexts_and_packages_are_proved_by_independent_check(case):
    check_contexts_and_packages(*case)


def test_invariant_warnings_follow_the_agreed_conditions(case):
    check_warnings(*case)


def test_invariant_no_internal_selection_or_example_plan_in_public_result(case):
    check_no_internal_selection_or_example_plan(*case)


# --- Детермінізм (НП-4) ----------------------------------------------------------------------------


@pytest.mark.parametrize("example", [D3_1, D3_2], ids=lambda e: e.name)
def test_two_runs_on_the_same_snapshot_give_identical_results(example):
    first = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    second = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert canonical_result(first) == canonical_result(second)
    assert [w.model_dump() for w in first.warnings] == [w.model_dump() for w in second.warnings]
    assert first.reference_selection == second.reference_selection, "внутрішній опорний контекст детермінований"
    assert first.scope == second.scope


def test_permuting_input_lists_does_not_change_local_categories_or_compatibility():
    example = D3_1
    base = categories_and_compatibility(analyze(example.snapshot, example.scope, NeverExpires()))  # type: ignore[arg-type]
    rng = random.Random(20261123)
    for _ in range(5):
        result = analyze(permuted(example.snapshot, rng), example.scope, NeverExpires())  # type: ignore[arg-type]
        assert categories_and_compatibility(result) == base
