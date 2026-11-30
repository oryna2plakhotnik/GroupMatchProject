"""Немає спільного рішення: локальні LINKED-пакети й крайні випадки П-1 (Епік 3, частина 3.8, issue #174).

Джерела: requirements.md (П-1, НП-10, «Група без жодного заняття не робить дисципліну повною»);
domain-model.md §3.5, §4, §7, §9; api.md §8.

Доповнює `test_analysis_local.py`, який не змінюється: у D3.1, D3.2, D5.1, D5.3 `linkedPackages == []`, тому тут
— фіксований набір, де дисципліна має лише пов'язані альтернативи, і три крайні випадки (`NO_SCHEDULED_CLASSES`,
група без жодного заняття, усі групи дисципліни з внутрішньою накладкою). Набори будуються в цьому файлі, а не в
`analysis_examples.py`: той модуль визначає параметризацію зафіксованих тестів.

Очікування не залежать від того, яка група стала внутрішнім опорним контекстом: він детермінований, але визначається
порядком UUID. БД не потрібна. Після фіксації не змінюється (docs/epics/README.md §6).
"""

import dataclasses
import random

import pytest
from analysis_examples import Example, NeverExpires, build, canonical_result, lecture, practice, uid, weeks
from analysis_invariants import (
    check_calendar_overlaps_are_well_formed_and_complete,
    check_catalog_overview,
    check_contexts_and_packages,
    check_discipline_and_group_consistency,
    check_inevitability_rules_and_proofs,
    check_internal_group_conflict_warning,
    check_no_internal_selection_or_example_plan,
    check_scope,
    check_state_and_outcome,
    check_warnings,
    permuted,
    run,
    warning_ids,
)

from app.domain.analysis import analyze
from app.domain.analysis.model import DisciplineSnapshot, GroupSnapshot


def discipline(result, example: Example, name: str):
    return next(d for d in result.discipline_analysis if d.discipline_id == example.d(name))


def group(result, example: Example, name: str):
    return next(g for g in result.group_categories if g.group_id == example.g(name))


def lesson_pair(example: Example, *labels: str) -> frozenset[str]:
    return frozenset(example.lesson(label) for label in labels)


def assert_no_solution(result, coverage: str) -> None:
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    assert result.coverage == coverage
    assert result.classification_complete is True and result.timed_out is False
    assert result.registration_guide == []


def run_generic_checks(example: Example, result, *, scope: bool = True) -> None:
    check_state_and_outcome(example, result)
    if scope:
        check_scope(example, result)
    check_catalog_overview(example, result)
    check_discipline_and_group_consistency(example, result)
    check_contexts_and_packages(example, result)
    check_warnings(example, result)
    check_no_internal_selection_or_example_plan(example, result)
    check_calendar_overlaps_are_well_formed_and_complete(example, result.calendar_overlaps)
    check_inevitability_rules_and_proofs(example, result)
    check_internal_group_conflict_warning(example, result)


# --- 1. Локальні LINKED-пакети ---------------------------------------------------------------------
#
# А1–Б1 (пн) і А2–Б2 (вт) конфліктують: кожна група А сумісна лише з однією групою Б і навпаки, тож в А і Б є лише
# пов'язані альтернативи. В1 і Г1 — єдині групи своїх дисциплін і перетинаються в п'ятницю: спільного рішення немає.

_LINKED_ROWS = [
    practice("А1", "Пн", "08:30", "09:50"),
    practice("А2", "Вт", "08:30", "09:50"),
    practice("Б1", "Пн", "08:30", "09:50"),
    practice("Б2", "Вт", "08:30", "09:50"),
    practice("В1", "Пт", "08:30", "09:50"),
    practice("Г1", "Пт", "09:00", "10:20"),
]
LINKED_ONLY = build("Лише пов'язані альтернативи", _LINKED_ROWS)
LINKED_ONLY_PARTIAL = build(
    "Лише пов'язані альтернативи, часткові дані",
    [*_LINKED_ROWS, practice("Z1", "Ср", "08:30", "09:50", None)],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)

# Єдина група іншої дисципліни, з якою сумісна група, і друга група тієї ж дисципліни.
_PARTNER = {"А1": "Б2", "А2": "Б1", "Б1": "А2", "Б2": "А1"}
_SIBLING = {"А1": "А2", "А2": "А1", "Б1": "Б2", "Б2": "Б1"}


@pytest.mark.parametrize("example", [LINKED_ONLY, LINKED_ONLY_PARTIAL], ids=lambda e: e.name)
class TestLocalLinkedPackages:
    @staticmethod
    def _expected_proof(example: Example) -> str:
        return "FULL_PLAN" if example.scope == "FULL" else "VERIFIED_SUBSET"

    def test_disciplines_have_only_linked_alternatives(self, example):
        result = run(example)
        assert_no_solution(result, "FULL" if example.scope == "FULL" else "PARTIAL")
        for name in ("А", "Б"):
            analysis = discipline(result, example, name)
            assert (analysis.classification_mode, analysis.category, analysis.qualification) == (
                "LOCAL",
                "LINKED",
                None,
            ), name
            assert analysis.admissible_group_count == 2, name
        for name in ("В", "Г"):
            analysis = discipline(result, example, name)
            assert (analysis.classification_mode, analysis.category) == ("LOCAL", "NO_CONFLICT_FREE_GROUP"), name
        assert group(result, example, "В1").compatibility == "NOT_FEASIBLE"
        assert group(result, example, "Г1").compatibility == "NOT_FEASIBLE"

    def test_each_discipline_has_one_reference_group_and_one_linked_group_and_no_single(self, example):
        result = run(example)
        for letter in ("А", "Б"):
            groups = [group(result, example, f"{letter}{i}") for i in (1, 2)]
            assert all(g.compatibility == "FEASIBLE" for g in groups)
            assert sorted(str(g.replacement_type) for g in groups) == ["LINKED", "None"], (
                "одна група — опорна, друга потребує пакета; окремої заміни немає"
            )
            assert all(g.single_replacement is None for g in groups)
        assert len(result.linked_packages) == 2
        assert warning_ids(result, "SINGLE_REPLACEMENTS_NOT_COMPOSABLE") is None

    def test_package_changes_exactly_the_target_discipline_and_its_partner(self, example):
        result = run(example)
        packages = {p.id: p for p in result.linked_packages}
        linked = [g for g in result.group_categories if g.replacement_type == "LINKED"]
        assert {g.discipline_id for g in linked} == {example.d("А"), example.d("Б")}
        for analysis in linked:
            name = next(n for n in _PARTNER if example.g(n) == analysis.group_id)
            letter, other = (("А", "Б") if name.startswith("А") else ("Б", "А"))
            assert len(analysis.package_ids) == 1
            package = packages[analysis.package_ids[0]]
            assert (package.target_discipline_id, package.target_group_id) == (example.d(letter), example.g(name))
            assert (package.mode, package.proof_scope, package.is_example) == (
                "LOCAL",
                self._expected_proof(example),
                True,
            )
            changes = {c.discipline_id: (c.from_group_id, c.to_group_id) for c in package.changes}
            assert len(package.changes) == 2 and set(changes) == {example.d("А"), example.d("Б")}
            assert changes[example.d(letter)] == (example.g(_SIBLING[name]), example.g(name))
            assert changes[example.d(other)] == (example.g(_SIBLING[_PARTNER[name]]), example.g(_PARTNER[name]))
            assert {(c.discipline_id, c.group_id) for c in package.conditions} == {
                (example.d("В"), example.g("В1")),
                (example.d("Г"), example.g("Г1")),
            }, "незмінювані дисципліни — в умовах; changes і conditions не перетинаються"

    def test_package_lists_the_remaining_conflict_with_its_proof_scope(self, example):
        result = run(example)
        for package in result.linked_packages:
            assert len(package.remaining_conflicts) == 1
            conflict = package.remaining_conflicts[0]
            assert frozenset(conflict.lesson_ids) == lesson_pair(example, "В1", "Г1")
            assert (conflict.day, conflict.overlap_start_time, conflict.overlap_end_time) == (5, "09:00", "09:50")
            assert conflict.proof_scope == self._expected_proof(example)
            if example.scope == "FULL":
                assert conflict.is_inevitable is True
            else:
                assert conflict.is_inevitable is not True, "за часткових даних неминучість не встановлюється"
                assert conflict.proof_scope != "FULL_PLAN"

    def test_generic_invariants_hold(self, example):
        run_generic_checks(example, run(example))


def test_linked_only_example_is_deterministic_for_any_input_order():
    base = canonical_result(run(LINKED_ONLY))
    rng = random.Random(20261130)
    for _ in range(5):
        result = analyze(permuted(LINKED_ONLY.snapshot, rng), LINKED_ONLY.scope, NeverExpires())  # type: ignore[arg-type]
        assert canonical_result(result) == base


# --- 2. Дисципліна NO_SCHEDULED_CLASSES за відсутності спільного рішення ---------------------------

_D5_1_ROWS = [
    practice("X1", "Пн", "08:30", "09:50", weeks(1, 7)),
    practice("Y1", "Пн", "08:30", "09:50", weeks(7, 14)),
]


def _extend(
    example: Example, name: str, *, disciplines: tuple = (), groups: tuple = ()
) -> Example:
    """Той самий набір із додатковими дисциплінами й групами, яких `build` не вміє виразити."""
    snapshot = dataclasses.replace(
        example.snapshot,
        disciplines=(*example.snapshot.disciplines, *disciplines),
        groups=(*example.snapshot.groups, *groups),
    )
    return Example(name=name, scope=example.scope, snapshot=snapshot, lesson_ids=example.lesson_ids)


NO_CLASSES = _extend(
    build("D5.1 основа", _D5_1_ROWS),
    "NO_SCHEDULED_CLASSES без спільного рішення",
    disciplines=(DisciplineSnapshot(id=uid("discipline:Н"), status="NO_SCHEDULED_CLASSES", data_complete=True),),
)


def test_no_scheduled_classes_discipline_does_not_make_the_result_partial_or_classified():
    example, result = NO_CLASSES, run(NO_CLASSES)
    assert_no_solution(result, "FULL")
    name = example.d("Н")
    assert name in result.scope.included_discipline_ids
    assert name not in result.scope.unaccounted_discipline_ids
    assert set(result.scope.included_group_ids) == {example.g("X1"), example.g("Y1")}
    assert result.scope.unchecked_group_ids == []

    analysis = discipline(result, example, "Н")
    assert (analysis.classification_mode, analysis.category, analysis.qualification) == (
        "NONE",
        None,
        "NO_GROUP_CHOICE",
    )
    assert analysis.admissible_group_count is None and analysis.found_group_count == 0

    for letter in ("X", "Y"):
        local = discipline(result, example, letter)
        assert (local.classification_mode, local.category) == ("LOCAL", "NO_CONFLICT_FREE_GROUP")
    assert warning_ids(result, "LOCAL_CLASSIFICATION") == {example.d("X"), example.d("Y")}
    assert warning_ids(result, "PARTIAL_DATA") is None


def test_no_scheduled_classes_discipline_is_reported_without_a_reference_group():
    result = run(NO_CLASSES)
    items = [i for i in result.reference_selection if i.discipline_id == NO_CLASSES.d("Н")]
    assert [(i.group_id, i.reason) for i in items] == [(None, "NO_SCHEDULED_CLASSES")]


def test_no_scheduled_classes_example_keeps_the_inevitable_overlap_and_generic_invariants():
    result = run(NO_CLASSES)
    pair = lesson_pair(NO_CLASSES, "X1", "Y1")
    overlap = next(o for o in result.calendar_overlaps if frozenset(o.lesson_ids) == pair)
    assert overlap.is_inevitable is True and overlap.proof_scope == "FULL_PLAN"
    # Еталон `check_scope` виводить враховані дисципліни з груп і не знає про NO_SCHEDULED_CLASSES (перевірено вище).
    run_generic_checks(NO_CLASSES, result, scope=False)


# --- 3. Дисципліна з групою без жодного заняття ----------------------------------------------------


def _lessonless_group(example: Example, discipline_name: str, group_name: str, *, new_discipline: bool) -> Example:
    """Група без занять — `UNCHECKED_MISSING_DATA`: вона не робить дисципліну повною (requirements.md)."""
    empty = GroupSnapshot(
        id=uid(f"group:{group_name}"),
        discipline_id=uid(f"discipline:{discipline_name}"),
        status="UNCHECKED_MISSING_DATA",
        lesson_ids=(),
    )
    disciplines = tuple(
        dataclasses.replace(d, data_complete=False) if d.id == empty.discipline_id else d
        for d in example.snapshot.disciplines
    )
    if new_discipline:
        disciplines += (DisciplineSnapshot(id=empty.discipline_id, status="CONFIRMED", data_complete=False),)
    snapshot = dataclasses.replace(example.snapshot, disciplines=disciplines, groups=(*example.snapshot.groups, empty))
    return Example(name=example.name, scope="VERIFIED_SUBSET", snapshot=snapshot, lesson_ids=example.lesson_ids)


EMPTY_GROUP_ALONGSIDE_COMPLETE = _lessonless_group(
    build("Група без занять поруч із повною групою", [*_D5_1_ROWS, practice("Ж1", "Пт", "08:30", "09:50")]),
    "Ж",
    "Ж2",
    new_discipline=False,
)
EMPTY_GROUP_ONLY = _lessonless_group(
    build("Єдина група без занять", _D5_1_ROWS), "Ж", "Ж1", new_discipline=True
)


def test_group_without_lessons_stays_unchecked_while_its_complete_sibling_is_analysed():
    example, result = EMPTY_GROUP_ALONGSIDE_COMPLETE, run(EMPTY_GROUP_ALONGSIDE_COMPLETE)
    assert_no_solution(result, "PARTIAL")
    empty = group(result, example, "Ж2")
    assert empty.compatibility == "UNCHECKED"
    assert (empty.replacement_type, empty.single_replacement, empty.package_ids) == (None, None, [])
    assert example.g("Ж2") not in result.scope.included_group_ids
    assert result.scope.unchecked_group_ids == [example.g("Ж2")]
    assert example.d("Ж") in result.scope.included_discipline_ids and result.scope.unaccounted_discipline_ids == []
    assert group(result, example, "Ж1").compatibility == "FEASIBLE"

    analysis = discipline(result, example, "Ж")
    assert (analysis.classification_mode, analysis.category, analysis.qualification) == (
        "LOCAL",
        None,
        "ONLY_VERIFIED_OPTION",
    ), "єдина серед перевірених варіантів, а не безумовна «Єдина сумісна група»"
    assert analysis.found_group_count == 2 and analysis.admissible_group_count == 1
    assert example.d("Ж") in (warning_ids(result, "PARTIAL_DATA") or set())
    assert warning_ids(result, "NO_SOLUTION_IN_SCOPE") is not None
    assert all(o.is_inevitable is not True and o.proof_scope != "FULL_PLAN" for o in result.calendar_overlaps)


def test_discipline_with_only_a_lessonless_group_is_unaccounted():
    example, result = EMPTY_GROUP_ONLY, run(EMPTY_GROUP_ONLY)
    assert_no_solution(result, "PARTIAL")
    assert result.scope.unaccounted_discipline_ids == [example.d("Ж")]
    assert example.d("Ж") not in result.scope.included_discipline_ids
    analysis = discipline(result, example, "Ж")
    assert (analysis.classification_mode, analysis.category, analysis.qualification) == ("NONE", None, "UNVERIFIED")
    assert analysis.found_group_count == 1 and analysis.admissible_group_count is None
    assert group(result, example, "Ж1").compatibility == "UNCHECKED"
    items = [i for i in result.reference_selection if i.discipline_id == example.d("Ж")]
    assert [(i.group_id, i.reason) for i in items] == [(None, "UNACCOUNTED")]


@pytest.mark.parametrize("example", [EMPTY_GROUP_ALONGSIDE_COMPLETE, EMPTY_GROUP_ONLY], ids=lambda e: e.name)
def test_lessonless_group_generic_invariants_hold(example):
    run_generic_checks(example, run(example))


# --- 4. Усі групи дисципліни мають внутрішню накладку ----------------------------------------------
#
# Лекція К (пн 08:30–09:50) перетинає практичні К1 і К2 (пн 09:00–10:20): жодна група К не має безконфліктних занять.
# Л1 і Л2 з К не конфліктують: внутрішня накладка К не впливає на допустимість груп Л, але лишається видимою.

ALL_INTERNAL = build(
    "Усі групи з внутрішньою накладкою",
    [
        lecture("К", "Пн", "08:30", "09:50"),
        practice("К1", "Пн", "09:00", "10:20"),
        practice("К2", "Пн", "09:00", "10:20"),
        practice("Л1", "Вт", "08:30", "09:50"),
        practice("Л2", "Ср", "08:30", "09:50"),
    ],
)


def test_all_groups_internally_overlapping_gives_no_conflict_free_group_with_internal_reason():
    example, result = ALL_INTERNAL, run(ALL_INTERNAL)
    assert_no_solution(result, "FULL")
    analysis = discipline(result, example, "К")
    assert (analysis.classification_mode, analysis.category) == ("LOCAL", "NO_CONFLICT_FREE_GROUP")
    assert analysis.admissible_group_count == 0 and analysis.found_group_count == 2
    assert group(result, example, "К1").compatibility == "NOT_FEASIBLE"
    assert group(result, example, "К2").compatibility == "NOT_FEASIBLE"
    assert "накладаються між собою" in analysis.explanation
    assert "конфліктує з усіма групами" not in analysis.explanation, (
        "причина — внутрішня накладка, а не конфлікт з іншими дисциплінами"
    )


def test_internal_overlaps_of_every_group_stay_visible_in_calendar_overlaps():
    example, result = ALL_INTERNAL, run(ALL_INTERNAL)
    internal = {frozenset(o.lesson_ids) for o in result.calendar_overlaps if o.kind == "INTERNAL_GROUP"}
    assert internal == {lesson_pair(example, "Лекція К", "К1"), lesson_pair(example, "Лекція К", "К2")}
    assert warning_ids(result, "CHECK_INTERNAL_GROUP_CONFLICT") == {example.d("К")}


def test_internal_overlap_of_another_discipline_does_not_affect_target_groups():
    example, result = ALL_INTERNAL, run(ALL_INTERNAL)
    analysis = discipline(result, example, "Л")
    assert (analysis.classification_mode, analysis.category) == ("LOCAL", "INDEPENDENT")
    assert analysis.admissible_group_count == 2
    assert group(result, example, "Л1").compatibility == "FEASIBLE"
    assert group(result, example, "Л2").compatibility == "FEASIBLE"
    assert warning_ids(result, "LOCAL_CLASSIFICATION") == {example.d("К"), example.d("Л")}


def test_all_internal_example_generic_invariants_hold():
    run_generic_checks(ALL_INTERNAL, run(ALL_INTERNAL))
