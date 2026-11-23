"""Контрольні приклади D1–D5 на рівні domain (Епік 3 §11.1–§11.3; requirements.md §6). БД не потрібна.

Очікування беруться лише з requirements.md §6 і контрактів (api.md §8, domain-model.md §5–§9). Опорний набір тестом не
задається: D2.1 допускає {Б1, В1, Е2} і {Б2, В2, Е2}, тому тест перевіряє достовірність контекстів незалежним
грубим перебором (`analysis_examples.py`), а не збіг із конкретним опорним набором.

Тести категорій і допустимості зеленіють після 3.4, перетинів — після 3.3, локальних наборів D3.*/D5.1/D5.3 — після 3.5.
Після фіксації не змінюються (docs/epics/README.md §6).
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
    D4_AFTER,
    D4_BEFORE,
    D5,
    D5_1,
    D5_2,
    D5_3,
    INTERNAL,
    MIXED,
    PARTIAL_NO_SOLUTION,
    Example,
    NeverExpires,
    all_overlap_pairs,
    all_selections,
    compatible_selections,
    complete_groups,
    feasible_group_ids,
    included_disciplines,
    lessons_by_id,
    naive_window,
    selection_conflicts,
    selection_lesson_ids,
)

from app.domain.analysis import analyze

_RESULTS: dict[str, object] = {}


def run(example: Example):
    """Результат `analyze` для набору (кешується в межах прогону: аналіз детермінований)."""
    if example.name not in _RESULTS:
        _RESULTS[example.name] = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    return _RESULTS[example.name]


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
    assert result.overlap_overview_complete is True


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


def assert_overlap(overlap, *, kind: str, day: int, start: str, end: str, weeks: list[int]) -> None:
    assert overlap.kind == kind
    assert overlap.day == day
    assert (overlap.overlap_start_time, overlap.overlap_end_time) == (start, end)
    assert list(overlap.weeks) == weeks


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


def test_d1_has_no_overlaps_and_shared_lecture_does_not_conflict_with_itself():
    result = run(D1)
    assert result.calendar_overlaps == []
    assert result.overlap_overview_complete is True
    # Лекція А — одне заняття для обох груп А (каталог: 5 практичних груп і 1 лекція).
    lectures = [lesson for lesson in D1.snapshot.lessons if lesson.type == "LECTURE"]
    assert len(lectures) == 1 and len(lectures[0].group_ids) == 2
    assert len(D1.snapshot.groups) == 5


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


def test_d1_changed_overlap_b2_with_lecture_is_not_inevitable():
    result = run(D1_CHANGED)
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == {lesson_pair(D1_CHANGED, "Б2", "Лекція А")}
    overlap = overlaps[lesson_pair(D1_CHANGED, "Б2", "Лекція А")]
    assert_overlap(overlap, kind="CROSS_DISCIPLINE", day=5, start="10:20", end="11:40", weeks=list(range(1, 15)))
    assert overlap.joint_group_ids == []
    assert overlap.is_inevitable is not True  # сумісний вибір існує через Б1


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


def test_d2_1_overlaps_are_between_alternatives_of_different_disciplines():
    result = run(D2_1)
    expected = {
        lesson_pair(D2_1, "Б1", "В2"),
        lesson_pair(D2_1, "Б1", "Е1"),
        lesson_pair(D2_1, "В2", "Е1"),
        lesson_pair(D2_1, "Б2", "В1"),
    }
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == expected
    for _pair, overlap in overlaps.items():
        assert overlap.kind == "CROSS_DISCIPLINE" and overlap.joint_group_ids == []
        assert overlap.is_inevitable is not True, "для Е1 неминучість пар не стверджується"
        assert (overlap.overlap_start_time, overlap.overlap_end_time) == ("08:30", "09:50")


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


def test_d2_2_new_direct_overlap_b1_e2_on_thursday():
    result = run(D2_2)
    overlaps = overlaps_by_pair(result)
    assert lesson_pair(D2_2, "Б1#2", "Е2#2") in overlaps
    new = overlaps[lesson_pair(D2_2, "Б1#2", "Е2#2")]
    assert_overlap(new, kind="CROSS_DISCIPLINE", day=4, start="08:30", end="09:50", weeks=list(range(1, 15)))
    # Попередні перетини D2.1 зберігаються.
    for pair in (("Б1", "В2"), ("Б1", "Е1"), ("В2", "Е1"), ("Б2", "В1")):
        assert lesson_pair(D2_2, *pair) in overlaps
    assert len(overlaps) == 5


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
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == {lesson_pair(D3_1, "А1", "Б1")}
    overlap = overlaps[lesson_pair(D3_1, "А1", "Б1")]
    assert_overlap(overlap, kind="CROSS_DISCIPLINE", day=1, start="09:00", end="09:50", weeks=list(range(1, 15)))
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"


def test_d3_2_lecture_overlap_is_inevitable_and_practices_do_not_overlap_each_other():
    result = run(D3_2)
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == {lesson_pair(D3_2, "Лекція А", "Лекція Б")}, "А1 і Б1 між собою не перетинаються"
    overlap = overlaps[lesson_pair(D3_2, "Лекція А", "Лекція Б")]
    assert_overlap(overlap, kind="CROSS_DISCIPLINE", day=1, start="09:00", end="09:50", weeks=list(range(1, 15)))
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"
    assert {g.group_id for g in result.group_categories} == {D3_2.g(n) for n in ("А1", "Б1", "В1", "В2", "Е1")}, (
        "лекції не отримують категорій вибору групи"
    )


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


def test_d4_before_no_overlap_is_established_for_the_unchecked_pair():
    result = run(D4_BEFORE)
    assert result.calendar_overlaps == [], "для А2–Б1 невідомі тижні: ні накладки, ні її відсутності не стверджується"
    assert result.overlap_overview_complete is True


def test_d4_after_weeks_set_gives_full_coverage_and_no_overlap():
    result = run(D4_AFTER)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, D4_AFTER, {"А": ("GLOBAL", "INDEPENDENT"), "Б": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert_compat(result, D4_AFTER, ["А1", "А2", "Б1"], [])
    assert result.calendar_overlaps == [], "А2 (8–14) і Б1 (1–7) не мають спільних тижнів"
    assert result.scope.unchecked_group_ids == [] and result.scope.unaccounted_discipline_ids == []


# --- D5 --------------------------------------------------------------------------------------------


def test_d5_disjoint_weeks_do_not_overlap():
    result = run(D5)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, D5, {"X": ("GLOBAL", "ONLY_COMPATIBLE"), "Y": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert_compat(result, D5, ["X1", "Y1"], [])
    assert result.calendar_overlaps == []


def test_d5_2_adjacent_lessons_do_not_overlap():
    result = run(D5_2)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    assert_disciplines(result, D5_2, {"X": ("GLOBAL", "ONLY_COMPATIBLE"), "Y": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert result.calendar_overlaps == []


@pytest.mark.parametrize(
    ("example", "start", "end", "weeks"),
    [(D5_1, "08:30", "09:50", [7]), (D5_3, "09:40", "09:50", list(range(1, 8)))],
    ids=["D5.1", "D5.3"],
)
def test_d5_inevitable_overlap_without_compatible_selection(example, start, end, weeks):
    result = run(example)
    assert_header(result, "NO_COMPATIBLE_SOLUTION", "FULL")
    assert_disciplines(
        result,
        example,
        {"X": ("LOCAL", "NO_CONFLICT_FREE_GROUP"), "Y": ("LOCAL", "NO_CONFLICT_FREE_GROUP")},
    )
    assert_compat(result, example, [], ["X1", "Y1"])
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == {lesson_pair(example, "X1", "Y1")}
    overlap = overlaps[lesson_pair(example, "X1", "Y1")]
    assert_overlap(overlap, kind="CROSS_DISCIPLINE", day=1, start=start, end=end, weeks=weeks)
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"


# --- Змішаний випадок, види перетину, часткові дані без рішення -----------------------------------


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
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == {lesson_pair(INTERNAL, "Лекція К", "К1")}
    overlap = overlaps[lesson_pair(INTERNAL, "Лекція К", "К1")]
    assert_overlap(overlap, kind="INTERNAL_GROUP", day=1, start="09:00", end="09:50", weeks=list(range(1, 15)))
    assert overlap.joint_group_ids == [INTERNAL.g("К1")]
    assert overlap.is_inevitable is not True
    assert_compat(result, INTERNAL, ["К2"], ["К1"])
    assert_disciplines(result, INTERNAL, {"К": ("GLOBAL", "ONLY_COMPATIBLE")})


def test_alternative_groups_overlap_is_not_a_conflict_of_joint_attendance():
    result = run(ALTERNATIVES)
    assert_header(result, "COMPATIBLE_SELECTION_FOUND", "FULL")
    overlaps = overlaps_by_pair(result)
    assert set(overlaps) == {lesson_pair(ALTERNATIVES, "К1", "К2")}
    overlap = overlaps[lesson_pair(ALTERNATIVES, "К1", "К2")]
    assert_overlap(overlap, kind="ALTERNATIVE_GROUPS", day=1, start="08:30", end="09:50", weeks=list(range(1, 15)))
    assert overlap.joint_group_ids == []
    assert overlap.is_inevitable is None and overlap.proof_scope is None
    assert_disciplines(result, ALTERNATIVES, {"К": ("GLOBAL", "INDEPENDENT"), "Л": ("GLOBAL", "ONLY_COMPATIBLE")})
    assert_compat(result, ALTERNATIVES, ["К1", "К2", "Л1"], [])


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
    assert overlap.is_inevitable is not True
    assert overlap.proof_scope != "FULL_PLAN"
    assert result.registration_guide == []


# --- Попередження (рішення Т1, 23.11; api.md §8 «ResultWarning») ----------------------------------


def warning_ids(result, code: str) -> set[str] | None:
    found = [w for w in result.warnings if w.code == code]
    assert len(found) <= 1, f"{code} не дублюється"
    return set(found[0].discipline_ids) if found else None


def test_warnings_for_partial_data_example():
    result = run(D4_BEFORE)
    assert warning_ids(result, "PARTIAL_DATA") == {D4_BEFORE.d("А")}
    assert warning_ids(result, "NO_SOLUTION_IN_SCOPE") is None
    assert warning_ids(result, "TIME_LIMIT") is None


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


def test_warning_single_replacements_not_composable_needs_two_disciplines():
    assert warning_ids(run(D1), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") == {D1.d("А"), D1.d("Б")}
    assert warning_ids(run(D2_1), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None
    assert warning_ids(run(D4_AFTER), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None  # SINGLE лише в одній дисципліні
    assert warning_ids(run(D3_1), "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None


def test_warning_check_internal_group_conflict():
    assert warning_ids(run(INTERNAL), "CHECK_INTERNAL_GROUP_CONFLICT") == {INTERNAL.d("К")}
    assert warning_ids(run(ALTERNATIVES), "CHECK_INTERNAL_GROUP_CONFLICT") is None
    assert warning_ids(run(D1), "CHECK_INTERNAL_GROUP_CONFLICT") is None


# --- Інваріанти для кожного результату (Епік 3 §11.3) ----------------------------------------------


@pytest.fixture(params=ALL_EXAMPLES, ids=lambda e: e.name)
def case(request):
    example: Example = request.param
    return example, run(example)


def test_invariant_state_and_outcome_match_bruteforce(case):
    example, result = case
    snapshot = example.snapshot
    assert result.timed_out is False and result.classification_complete is True
    assert result.overlap_overview_complete is True
    expected_partial = any(g.status != "COMPLETE" for g in snapshot.groups)
    assert result.coverage == ("PARTIAL" if expected_partial else "FULL")
    expected_outcome = "COMPATIBLE_SELECTION_FOUND" if compatible_selections(snapshot) else "NO_COMPATIBLE_SOLUTION"
    assert result.outcome == expected_outcome
    if result.outcome != "COMPATIBLE_SELECTION_FOUND":
        assert result.registration_guide == []
    assert not any(w.code in ("TIME_LIMIT", "OVERLAP_OVERVIEW_NOT_FINISHED") for w in result.warnings)


def test_invariant_scope_matches_data(case):
    example, result = case
    snapshot = example.snapshot
    included = included_disciplines(snapshot)
    assert set(result.scope.included_discipline_ids) == set(included)
    assert set(result.scope.included_group_ids) == {g.id for d in included for g in complete_groups(snapshot, d)}
    assert set(result.scope.unchecked_group_ids) == {g.id for g in snapshot.groups if g.status != "COMPLETE"}
    assert set(result.scope.unaccounted_discipline_ids) == {d.id for d in snapshot.disciplines if d.id not in included}


def test_invariant_catalog_overview_covers_every_group_once(case):
    example, result = case
    ids = [g.group_id for g in result.group_categories]
    assert len(ids) == len(set(ids))
    assert set(ids) == {g.id for g in example.snapshot.groups}, "UNCHECKED і недопустимі групи залишаються в результаті"


def test_invariant_calendar_overlaps_are_well_formed_and_complete(case):
    example, result = case
    snapshot = example.snapshot
    lessons = lessons_by_id(snapshot)
    groups = {g.id: g for g in snapshot.groups}
    seen = set()
    for overlap in result.calendar_overlaps:
        first, second = overlap.lesson_ids
        assert first != second
        assert first < second, "канонічний порядок пари — за зростанням рядкового UUID (рішення Т1, 23.11)"
        assert frozenset((first, second)) not in seen
        seen.add(frozenset((first, second)))
        a, b = lessons[first], lessons[second]
        assert (a.placement, b.placement) == ("PLACEABLE", "PLACEABLE")
        day, start, end, weeks = naive_window(a, b)
        assert (overlap.day, overlap.overlap_start_time, overlap.overlap_end_time) == (day, start, end)
        assert overlap.overlap_start_time < overlap.overlap_end_time
        assert list(overlap.weeks) == weeks and weeks
        joint = sorted(g.id for g in groups.values() if first in g.lesson_ids and second in g.lesson_ids)
        if a.discipline_id != b.discipline_id:
            assert overlap.kind == "CROSS_DISCIPLINE" and overlap.joint_group_ids == []
        elif joint:
            assert overlap.kind == "INTERNAL_GROUP" and sorted(overlap.joint_group_ids) == joint
        else:
            assert overlap.kind == "ALTERNATIVE_GROUPS" and overlap.joint_group_ids == []
            assert overlap.is_inevitable is None and overlap.proof_scope is None
    assert seen == all_overlap_pairs(snapshot), "overlapOverviewComplete = true: усі пари PLACEABLE-занять"


def test_invariant_inevitability_rules_and_proofs(case):
    example, result = case
    snapshot = example.snapshot
    in_scope = {
        lesson_id
        for d in included_disciplines(snapshot)
        for g in complete_groups(snapshot, d)
        for lesson_id in g.lesson_ids
    }
    selections = all_selections(snapshot)
    for overlap in result.calendar_overlaps:
        pair = set(overlap.lesson_ids)
        if overlap.is_inevitable is not None:
            assert overlap.proof_scope is not None
        if result.coverage == "PARTIAL":
            assert overlap.is_inevitable is not True
            assert overlap.proof_scope != "FULL_PLAN"
        if not pair <= in_scope:
            assert overlap.is_inevitable is None and overlap.proof_scope is None, "поза областю перевірки"
        if overlap.is_inevitable is True:
            assert overlap.proof_scope == "FULL_PLAN"
            assert all(pair <= selection_lesson_ids(snapshot, list(s.values())) for s in selections)
        if overlap.is_inevitable is False:
            avoiding = [s for s in selections if not pair <= selection_lesson_ids(snapshot, list(s.values()))]
            if result.outcome == "COMPATIBLE_SELECTION_FOUND":
                avoiding = [s for s in avoiding if not selection_conflicts(snapshot, list(s.values()))]
            assert avoiding, "false вимагає перевіреної комбінації без цієї пари"
        if result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL":
            assert overlap.is_inevitable is not True


def test_invariant_discipline_and_group_consistency(case):
    example, result = case
    snapshot = example.snapshot
    included = set(included_disciplines(snapshot))
    feasible_by_discipline: dict[str, int] = {}
    for g in result.group_categories:
        if g.compatibility == "FEASIBLE":
            feasible_by_discipline[g.discipline_id] = feasible_by_discipline.get(g.discipline_id, 0) + 1
        source = next(x for x in snapshot.groups if x.id == g.group_id)
        assert g.discipline_id == source.discipline_id
        if source.status == "COMPLETE":
            assert g.compatibility in ("FEASIBLE", "NOT_FEASIBLE")
        else:
            assert g.compatibility == "UNCHECKED"
        if g.compatibility != "FEASIBLE":
            assert g.replacement_type is None and g.single_replacement is None and g.package_ids == []
    for analysis in result.discipline_analysis:
        found = len([g for g in snapshot.groups if g.discipline_id == analysis.discipline_id])
        assert analysis.found_group_count == found
        if analysis.discipline_id not in included:
            continue
        admissible = feasible_by_discipline.get(analysis.discipline_id, 0)
        assert analysis.admissible_group_count == admissible
        if analysis.category == "ONLY_COMPATIBLE":
            assert admissible == 1 and result.coverage == "FULL"
        if analysis.category in ("INDEPENDENT", "LINKED"):
            assert admissible >= 2
        if analysis.category == "NO_CONFLICT_FREE_GROUP":
            assert admissible == 0 and analysis.classification_mode == "LOCAL"
        if result.coverage == "PARTIAL" and admissible == 1:
            assert analysis.category is None and analysis.qualification == "ONLY_VERIFIED_OPTION"
        if result.outcome == "NO_COMPATIBLE_SOLUTION":
            assert analysis.classification_mode == "LOCAL"
        if result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL":
            assert analysis.classification_mode == "GLOBAL"
            # Рівно одна допустима група дисципліни — опорна (replacementType = null); решта має тип заміни.
            feasible = [
                g
                for g in result.group_categories
                if g.discipline_id == analysis.discipline_id and g.compatibility == "FEASIBLE"
            ]
            assert [g.replacement_type for g in feasible].count(None) == 1


@pytest.mark.parametrize(
    "example",
    [e for e in ALL_EXAMPLES if compatible_selections(e.snapshot)],
    ids=lambda e: e.name,
)
def test_invariant_global_feasibility_matches_bruteforce(example):
    """За спільного рішення FEASIBLE ⇔ група входить до якогось повного сумісного вибору (domain-model.md §6.1)."""
    result = run(example)
    expected = feasible_group_ids(example.snapshot)
    actual = {g.group_id for g in result.group_categories if g.compatibility == "FEASIBLE"}
    assert actual == expected
    for g in result.group_categories:
        if g.compatibility == "NOT_FEASIBLE":
            assert g.group_id not in expected


def test_invariant_contexts_and_packages_are_proved_by_independent_check(case):
    example, result = case
    snapshot = example.snapshot
    included = set(included_disciplines(snapshot))
    group_discipline = {g.id: g.discipline_id for g in snapshot.groups}
    group_status = {g.id: g.status for g in snapshot.groups}
    modes = {d.discipline_id: d.classification_mode for d in result.discipline_analysis}
    packages = {p.id: p for p in result.linked_packages}
    assert len(packages) == len(result.linked_packages), "ID пакетів унікальні"
    referenced: set[str] = set()

    def conflicts_involving(groups: list[str], target_group: str) -> set[frozenset[str]]:
        own = set(next(g for g in snapshot.groups if g.id == target_group).lesson_ids)
        return {pair for pair in selection_conflicts(snapshot, groups) if pair & own}

    for analysis in result.group_categories:
        if analysis.replacement_type == "SINGLE":
            assert analysis.package_ids == [] and analysis.single_replacement is not None
            context = analysis.single_replacement
            assert context.to_group_id == analysis.group_id and context.from_group_id != context.to_group_id
            assert (
                group_discipline[context.from_group_id]
                == group_discipline[context.to_group_id]
                == analysis.discipline_id
            )
            assert context.mode == modes[analysis.discipline_id]
            conditioned = [c.discipline_id for c in context.conditions]
            assert len(conditioned) == len(set(conditioned)) and analysis.discipline_id not in conditioned
            assert set(conditioned) == included - {analysis.discipline_id}, (
                "умови — усі незмінювані враховані дисципліни"
            )
            for c in context.conditions:
                assert group_discipline[c.group_id] == c.discipline_id and group_status[c.group_id] == "COMPLETE"
            fixed = [c.group_id for c in context.conditions]
            if result.coverage == "PARTIAL":
                assert context.proof_scope == "VERIFIED_SUBSET"
            if context.mode == "GLOBAL":
                assert not selection_conflicts(snapshot, [*fixed, context.to_group_id])
                assert not selection_conflicts(snapshot, [*fixed, context.from_group_id]), "вихідний контекст сумісний"
                if result.coverage == "FULL":
                    assert context.proof_scope == "FULL_PLAN"
            else:
                assert not conflicts_involving([*fixed, context.to_group_id], context.to_group_id)
        elif analysis.replacement_type == "LINKED":
            assert analysis.single_replacement is None and analysis.package_ids
            for package_id in analysis.package_ids:
                assert package_id in packages, "packageIds посилаються на linkedPackages"
                assert packages[package_id].target_group_id == analysis.group_id
                referenced.add(package_id)
        else:
            assert analysis.single_replacement is None and analysis.package_ids == []
    assert referenced == set(packages), "кожен пакет доступний через packageIds групи"

    for package in packages.values():
        assert package.is_example is True
        changed = [c.discipline_id for c in package.changes]
        fixed_disciplines = [c.discipline_id for c in package.conditions]
        assert len(changed) == len(set(changed)) and len(fixed_disciplines) == len(set(fixed_disciplines))
        assert not set(changed) & set(fixed_disciplines), "changes ∩ conditions = ∅"
        assert set(changed) | set(fixed_disciplines) == included
        assert package.target_discipline_id in changed
        target_change = next(c for c in package.changes if c.discipline_id == package.target_discipline_id)
        assert target_change.to_group_id == package.target_group_id
        for change in package.changes:
            assert change.from_group_id != change.to_group_id
            assert (
                group_discipline[change.from_group_id] == group_discipline[change.to_group_id] == change.discipline_id
            )
        for c in package.conditions:
            assert group_discipline[c.group_id] == c.discipline_id and group_status[c.group_id] == "COMPLETE"
        fixed = [c.group_id for c in package.conditions]
        after = fixed + [c.to_group_id for c in package.changes]
        assert package.mode == modes[package.target_discipline_id]
        if package.mode == "GLOBAL":
            assert package.remaining_conflicts == []
            assert not selection_conflicts(snapshot, after), "пакет перевірений цілком"
            assert not selection_conflicts(snapshot, fixed + [c.from_group_id for c in package.changes])
        else:
            assert not conflicts_involving(after, package.target_group_id)
            remaining = {frozenset(c.lesson_ids) for c in package.remaining_conflicts}
            assert remaining == selection_conflicts(snapshot, after), "перелічує конфлікти, що залишилися"
        if result.coverage == "PARTIAL":
            assert package.proof_scope == "VERIFIED_SUBSET"
            assert all(
                c.is_inevitable is not True and c.proof_scope != "FULL_PLAN" for c in package.remaining_conflicts
            )


def test_invariant_warnings_follow_the_agreed_conditions(case):
    example, result = case
    snapshot = example.snapshot
    included = set(included_disciplines(snapshot))
    partial = result.coverage == "PARTIAL"
    codes = [w.code for w in result.warnings]
    assert len(codes) == len(set(codes)), "кожен код не більше одного разу"
    assert ("PARTIAL_DATA" in codes) == partial
    if partial:
        expected = {d.id for d in snapshot.disciplines if d.id not in included} | {
            g.discipline_id for g in snapshot.groups if g.status != "COMPLETE"
        }
        assert warning_ids(result, "PARTIAL_DATA") == expected
    assert ("NO_SOLUTION_IN_SCOPE" in codes) == (partial and result.outcome == "NO_COMPATIBLE_SOLUTION")
    local = {d.discipline_id for d in result.discipline_analysis if d.classification_mode == "LOCAL"}
    assert ("LOCAL_CLASSIFICATION" in codes) == bool(local)
    if local:
        assert warning_ids(result, "LOCAL_CLASSIFICATION") == local
    singles = {g.discipline_id for g in result.group_categories if g.replacement_type == "SINGLE"}
    assert ("SINGLE_REPLACEMENTS_NOT_COMPOSABLE" in codes) == (len(singles) >= 2)
    if len(singles) >= 2:
        assert warning_ids(result, "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") == singles
    internal = {
        discipline_id
        for o in result.calendar_overlaps
        if o.kind == "INTERNAL_GROUP"
        for discipline_id in (lessons_by_id(snapshot)[o.lesson_ids[0]].discipline_id,)
    }
    assert ("CHECK_INTERNAL_GROUP_CONFLICT" in codes) == bool(internal)
    if internal:
        assert warning_ids(result, "CHECK_INTERNAL_GROUP_CONFLICT") == internal


def test_invariant_no_internal_selection_or_example_plan_in_public_result(case):
    _, result = case
    fields = {name for name in vars(result)}
    assert {"current_selection", "example_kind", "resulting_selection"}.isdisjoint(fields)
    for package in result.linked_packages:
        assert not hasattr(package, "resulting_selection")
        assert not hasattr(package, "reference_selection")
    for analysis in result.group_categories:
        assert not hasattr(analysis, "reference_selection")
