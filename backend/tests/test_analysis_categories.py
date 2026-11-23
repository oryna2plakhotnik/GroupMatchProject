"""Категоризація для наборів зі спільним рішенням (Епік 3, частина 3.4; requirements.md §6; domain-model.md §6).

БД не потрібна. Очікування беруться лише з requirements.md §6 і контрактів. Опорний набір тестом не задається: D2.1
допускає {Б1, В1, Е2} і {Б2, В2, Е2}, тому тест перевіряє достовірність контекстів незалежним грубим перебором
(`analysis_examples.py`, `analysis_invariants.py`), а не збіг із конкретним опорним набором.

Файл зеленіє після 3.4 окремо від 3.3 і 3.5: тут немає тверджень про `calendarOverlaps`, `overlapOverviewComplete`,
`isInevitable` і набори без спільного рішення (це `test_analysis_calendar_overlaps.py`, `test_analysis_local.py`,
`test_analysis_integration.py`). Після фіксації не змінюється (docs/epics/README.md §6).
"""

import random

import pytest
from analysis_examples import (
    ALTERNATIVES,
    D1,
    D1_CHANGED,
    D2_1,
    D2_2,
    D4_AFTER,
    D4_BEFORE,
    D5,
    D5_2,
    INTERNAL,
    MIXED,
    SOLUTION_EXAMPLES,
    Example,
    NeverExpires,
    canonical_result,
    categories_and_compatibility,
)
from analysis_invariants import (
    check_catalog_overview,
    check_contexts_and_packages,
    check_discipline_and_group_consistency,
    check_global_feasibility,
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


# --- D1 --------------------------------------------------------------------------------------------


def test_d1_independent_and_only_compatible_categories():
    result = run(D1)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(
        result, D1, {"А": ("GLOBAL", "INDEPENDENT"), "Б": ("GLOBAL", "INDEPENDENT"), "Е": ("GLOBAL", "ONLY_COMPATIBLE")}
    )
    assert_compat(result, D1, ["А1", "А2", "Б1", "Б2", "Е1"], [])
    assert [discipline(result, D1, n).admissible_group_count for n in ("А", "Б", "Е")] == [2, 2, 1]
    assert [discipline(result, D1, n).found_group_count for n in ("А", "Б", "Е")] == [2, 2, 1]


def test_d1_alternatives_are_single_replacements_without_other_changes():
    result = run(D1)
    for name, pair in (("А", ("А1", "А2")), ("Б", ("Б1", "Б2"))):
        types = {g: group(result, D1, g).replacement_type for g in pair}
        assert sorted(types.values(), key=str) == [None, "SINGLE"], f"{name}: одна група опорна, інша — SINGLE"
        for g in pair:
            analysis = group(result, D1, g)
            if analysis.replacement_type == "SINGLE":
                context = analysis.single_replacement
                assert context is not None and analysis.package_ids == []
                assert context.mode == "GLOBAL" and context.proof_scope == "FULL_PLAN"
                assert context.to_group_id == D1.g(g)
                assert context.from_group_id == D1.g(next(x for x in pair if x != g))
    assert group(result, D1, "Е1").replacement_type is None
    assert result.linked_packages == []


def test_d1_scope_lists_all_disciplines_and_groups():
    result = run(D1)
    scope = result.scope
    assert set(scope.included_discipline_ids) == {D1.d(n) for n in ("А", "Б", "Е")}
    assert set(scope.included_group_ids) == {D1.g(n) for n in ("А1", "А2", "Б1", "Б2", "Е1")}
    assert scope.unaccounted_discipline_ids == [] and scope.unchecked_group_ids == []


def test_d1_changed_b2_has_no_conflict_free_selection_but_selection_exists():
    result = run(D1_CHANGED)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(
        result,
        D1_CHANGED,
        {"А": ("GLOBAL", "INDEPENDENT"), "Б": ("GLOBAL", "ONLY_COMPATIBLE"), "Е": ("GLOBAL", "ONLY_COMPATIBLE")},
    )
    assert_compat(result, D1_CHANGED, ["А1", "А2", "Б1", "Е1"], ["Б2"])
    assert group(result, D1_CHANGED, "Б2").replacement_type is None


def test_d1_changed_replacing_a1_a2_does_not_remove_the_b2_conflict():
    """Контексти заміни А1↔А2 фіксують Б1 (а не Б2) і Е1: заміна в А накладку Б2–лекція А не усуває."""
    result = run(D1_CHANGED)
    singles = [
        group(result, D1_CHANGED, n) for n in ("А1", "А2") if group(result, D1_CHANGED, n).replacement_type == "SINGLE"
    ]
    assert singles
    for single in singles:
        conditions = {(c.discipline_id, c.group_id) for c in single.single_replacement.conditions}
        assert conditions == {(D1_CHANGED.d("Б"), D1_CHANGED.g("Б1")), (D1_CHANGED.d("Е"), D1_CHANGED.g("Е1"))}


# --- D2.1, D2.2 ------------------------------------------------------------------------------------


def test_d2_1_categories_and_feasibility():
    result = run(D2_1)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(
        result, D2_1, {"Б": ("GLOBAL", "LINKED"), "В": ("GLOBAL", "LINKED"), "Е": ("GLOBAL", "ONLY_COMPATIBLE")}
    )
    assert_compat(result, D2_1, ["Б1", "Б2", "В1", "В2", "Е2"], ["Е1"])
    assert [discipline(result, D2_1, n).admissible_group_count for n in ("Б", "В", "Е")] == [2, 2, 1]
    assert group(result, D2_1, "Е1").replacement_type is None
    assert group(result, D2_1, "Е2").replacement_type is None


def test_d2_1_linked_packages_swap_b_and_v_together_under_e2():
    result = run(D2_1)
    types = {n: group(result, D2_1, n).replacement_type for n in ("Б1", "Б2", "В1", "В2")}
    # Опорний контекст — {Б1, В1, Е2} або {Б2, В2, Е2}: у Б і В рівно одна група пов'язана, інша — опорна (null).
    assert sorted(v or "-" for v in (types["Б1"], types["Б2"])) == ["-", "LINKED"]
    assert sorted(v or "-" for v in (types["В1"], types["В2"])) == ["-", "LINKED"]
    assert (types["Б1"] == "LINKED") == (types["В1"] == "LINKED"), "опорний контекст єдиний для Б і В"
    assert result.linked_packages
    forward = {(D2_1.g("Б1"), D2_1.g("Б2")), (D2_1.g("В1"), D2_1.g("В2"))}
    backward = {(D2_1.g("Б2"), D2_1.g("Б1")), (D2_1.g("В2"), D2_1.g("В1"))}
    for package in result.linked_packages:
        changes = {(c.from_group_id, c.to_group_id) for c in package.changes}
        assert changes in (forward, backward), "пакет Б1→Б2 + В1→В2 або зворотний"
        assert {c.discipline_id for c in package.changes} == {D2_1.d("Б"), D2_1.d("В")}
        assert [(c.discipline_id, c.group_id) for c in package.conditions] == [(D2_1.d("Е"), D2_1.g("Е2"))]
        assert package.mode == "GLOBAL" and package.remaining_conflicts == []
        assert package.target_discipline_id in {D2_1.d("Б"), D2_1.d("В")}


def test_d2_2_only_one_compatible_selection_remains():
    result = run(D2_2)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(
        result,
        D2_2,
        {n: ("GLOBAL", "ONLY_COMPATIBLE") for n in ("Б", "В", "Е")},
    )
    assert_compat(result, D2_2, ["Б2", "В2", "Е2"], ["Б1", "В1", "Е1"])
    assert result.linked_packages == []
    for name in ("Б1", "Б2", "В1", "В2", "Е1", "Е2"):
        analysis = group(result, D2_2, name)
        assert analysis.replacement_type is None and analysis.package_ids == []
    assert {discipline(result, D2_2, n).admissible_group_count for n in ("Б", "В", "Е")} == {1}


# --- D4 (неповні дані) -----------------------------------------------------------------------------


def test_d4_before_partial_coverage_with_verified_options_only():
    result = run(D4_BEFORE)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "PARTIAL")
    for name in ("А", "Б"):
        analysis = discipline(result, D4_BEFORE, name)
        assert analysis.category is None and analysis.qualification == "ONLY_VERIFIED_OPTION", name
    assert_compat(result, D4_BEFORE, ["А1", "Б1"], [])
    assert group(result, D4_BEFORE, "А2").compatibility == "UNCHECKED"
    assert all(d.category != "ONLY_COMPATIBLE" for d in result.discipline_analysis)
    assert all(g.compatibility != "NOT_FEASIBLE" for g in result.group_categories), "неперевірену групу не відкидаємо"


def test_d4_before_scope_keeps_unchecked_group_visible_and_outside_computation():
    result = run(D4_BEFORE)
    scope = result.scope
    assert set(scope.included_discipline_ids) == {D4_BEFORE.d("А"), D4_BEFORE.d("Б")}
    assert set(scope.included_group_ids) == {D4_BEFORE.g("А1"), D4_BEFORE.g("Б1")}
    assert scope.unchecked_group_ids == [D4_BEFORE.g("А2")]
    assert scope.unaccounted_discipline_ids == []


def test_d4_after_weeks_set_gives_full_coverage():
    result = run(D4_AFTER)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, D4_AFTER, {"А": ("GLOBAL", "INDEPENDENT"), "Б": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert_compat(result, D4_AFTER, ["А1", "А2", "Б1"], [])
    assert result.scope.unchecked_group_ids == [] and result.scope.unaccounted_discipline_ids == []


# --- D5 --------------------------------------------------------------------------------------------


def test_d5_disjoint_weeks_make_both_groups_the_only_compatible():
    result = run(D5)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, D5, {"X": ("GLOBAL", "ONLY_COMPATIBLE"), "Y": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert_compat(result, D5, ["X1", "Y1"], [])


def test_d5_2_adjacent_lessons_make_both_groups_the_only_compatible():
    result = run(D5_2)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, D5_2, {"X": ("GLOBAL", "ONLY_COMPATIBLE"), "Y": ("GLOBAL", "ONLY_COMPATIBLE")})


# --- Змішаний випадок, внутрішня накладка групи, альтернативні групи ------------------------------


def test_mixed_single_and_linked_alternatives_make_the_discipline_linked():
    """US-21, Gherkin «Змішаний випадок»: дисципліна LINKED, окремі альтернативи зберігають власний тип."""
    result = run(MIXED)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert discipline(result, MIXED, "Б").category == "LINKED"
    assert discipline(result, MIXED, "Б").admissible_group_count == 3
    types = {group(result, MIXED, n).replacement_type for n in ("Б1", "Б2", "Б3")}
    assert {"SINGLE", "LINKED"} <= types


def test_internal_group_overlap_lecture_with_practice_makes_the_group_not_feasible():
    result = run(INTERNAL)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_compat(result, INTERNAL, ["К2"], ["К1"])
    assert_disciplines(result, INTERNAL, {"К": ("GLOBAL", "ONLY_COMPATIBLE")})


def test_alternative_groups_overlap_is_not_a_conflict_of_joint_attendance():
    result = run(ALTERNATIVES)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, ALTERNATIVES, {"К": ("GLOBAL", "INDEPENDENT"), "Л": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert_compat(result, ALTERNATIVES, ["К1", "К2", "Л1"], [])


# --- Попередження (рішення Т1, 23.11; api.md §8 «ResultWarning») ----------------------------------


def test_warnings_for_partial_data_example():
    result = run(D4_BEFORE)
    assert warning_ids(result, "PARTIAL_DATA") == {D4_BEFORE.d("А")}
    assert warning_ids(result, "NO_SOLUTION_IN_SCOPE") is None
    assert warning_ids(result, "TIME_LIMIT") is None


def test_warning_single_replacements_not_composable_needs_two_disciplines():
    assert warning_ids(run(D1), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") == {D1.d("А"), D1.d("Б")}
    assert warning_ids(run(D2_1), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None
    assert warning_ids(run(D4_AFTER), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None  # SINGLE лише в одній дисципліні


# --- Інваріанти для кожного результату зі спільним рішенням (Епік 3 §11.3) ------------------------


@pytest.fixture(params=SOLUTION_EXAMPLES, ids=lambda e: e.name)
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


def test_invariant_global_feasibility_matches_bruteforce(case):
    """За спільного рішення FEASIBLE ⇔ група входить до якогось повного сумісного вибору (domain-model.md §6.1)."""
    check_global_feasibility(*case)


def test_invariant_contexts_and_packages_are_proved_by_independent_check(case):
    check_contexts_and_packages(*case)


def test_invariant_warnings_follow_the_agreed_conditions(case):
    check_warnings(*case)


def test_invariant_no_internal_selection_or_example_plan_in_public_result(case):
    check_no_internal_selection_or_example_plan(*case)


# --- Детермінізм (НП-4) ----------------------------------------------------------------------------


@pytest.mark.parametrize("example", [D1, D2_1, D2_2, D4_BEFORE, MIXED], ids=lambda e: e.name)
def test_two_runs_on_the_same_snapshot_give_identical_results(example):
    first = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    second = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert canonical_result(first) == canonical_result(second)
    assert [w.model_dump() for w in first.warnings] == [w.model_dump() for w in second.warnings]
    assert first.reference_selection == second.reference_selection, "внутрішній опорний контекст детермінований"
    assert first.scope == second.scope


@pytest.mark.parametrize("example", [D1, D2_1, D2_2, MIXED], ids=lambda e: e.name)
def test_permuting_input_lists_does_not_change_categories_or_compatibility(example):
    base = categories_and_compatibility(analyze(example.snapshot, example.scope, NeverExpires()))  # type: ignore[arg-type]
    rng = random.Random(20261123)
    for _ in range(5):
        result = analyze(permuted(example.snapshot, rng), example.scope, NeverExpires())  # type: ignore[arg-type]
        assert categories_and_compatibility(result) == base
