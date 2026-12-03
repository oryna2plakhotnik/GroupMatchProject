"""Спільні запуск і перевірки результату `analyze` для тестів частин 3.3–3.5 (Епік 3 §11.1, §11.3). Не тест.

Кожна перевірка — `check_*(example, result)` і належить одній частині епіку, тому тести частин викликають лише потрібні
їм перевірки й зеленіють незалежно: `check_state_and_outcome`, `check_scope`, `check_catalog_overview`,
`check_discipline_and_group_consistency`, `check_global_feasibility`, `check_contexts_and_packages`, `check_warnings`
і `check_no_internal_selection_or_example_plan` — категорії й допустимість (3.4 для наборів зі спільним рішенням,
3.5 для наборів без нього); `check_calendar_overlaps_are_well_formed_and_complete` — перетини (3.3); решта — те, що
потребує зібраного `analyze()` (перетини разом із категоріями й неминучістю).

Перевірки не залежать від коду продукту: вони порівнюють результат із незалежним грубим перебором з `analysis_examples`.
"""

import dataclasses
import random

from analysis_examples import (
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


def warning_ids(result, code: str) -> set[str] | None:
    found = [w for w in result.warnings if w.code == code]
    assert len(found) <= 1, f"{code} не дублюється"
    return set(found[0].discipline_ids) if found else None


def permuted(snapshot, rng: random.Random):
    """Знімок із довільно переставленими списками входу (НП-4: порядок входу не впливає на категорії)."""

    def shuffled(items):
        items = list(items)
        rng.shuffle(items)
        return tuple(items)

    return dataclasses.replace(
        snapshot,
        disciplines=shuffled(snapshot.disciplines),
        groups=shuffled(dataclasses.replace(g, lesson_ids=shuffled(g.lesson_ids)) for g in snapshot.groups),
        lessons=shuffled(
            dataclasses.replace(lesson, group_ids=shuffled(lesson.group_ids)) for lesson in snapshot.lessons
        ),
    )


def check_overlap_overview_flag(example, result):
    """Зібраний `analyze()`: огляд перетинів завершено й не позначений як незавершений."""
    assert result.overlap_overview_complete is True
    assert not any(w.code == "OVERLAP_OVERVIEW_NOT_FINISHED" for w in result.warnings)


def check_state_and_outcome(example, result):
    snapshot = example.snapshot
    assert result.timed_out is False and result.classification_complete is True
    expected_partial = any(g.status != "COMPLETE" for g in snapshot.groups)
    assert result.coverage == ("PARTIAL" if expected_partial else "FULL")
    expected_outcome = "COMPATIBLE_SELECTION_FOUND" if compatible_selections(snapshot) else "NO_COMPATIBLE_SOLUTION"
    assert result.outcome == expected_outcome
    if result.outcome != "COMPATIBLE_SELECTION_FOUND":
        assert result.registration_guide == []
    assert not any(w.code == "TIME_LIMIT" for w in result.warnings)


def check_scope(example, result):
    snapshot = example.snapshot
    included = included_disciplines(snapshot)
    assert set(result.scope.included_discipline_ids) == set(included)
    assert set(result.scope.included_group_ids) == {g.id for d in included for g in complete_groups(snapshot, d)}
    assert set(result.scope.unchecked_group_ids) == {g.id for g in snapshot.groups if g.status != "COMPLETE"}
    assert set(result.scope.unaccounted_discipline_ids) == {d.id for d in snapshot.disciplines if d.id not in included}


def check_catalog_overview(example, result):
    ids = [g.group_id for g in result.group_categories]
    assert len(ids) == len(set(ids))
    assert set(ids) == {g.id for g in example.snapshot.groups}, "UNCHECKED і недопустимі групи залишаються в результаті"


def check_calendar_overlaps_are_well_formed_and_complete(example, overlaps):
    snapshot = example.snapshot
    lessons = lessons_by_id(snapshot)
    groups = {g.id: g for g in snapshot.groups}
    seen = set()
    for overlap in overlaps:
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
        elif a.type == "LECTURE" and b.type == "LECTURE":
            # Лекції дисципліни без жодної групи (фіксовані лекції): обов'язкові за будь-якого вибору (issue #205).
            assert overlap.kind == "FIXED_LECTURES" and overlap.joint_group_ids == []
        else:
            assert overlap.kind == "ALTERNATIVE_GROUPS" and overlap.joint_group_ids == []
            assert overlap.is_inevitable is None and overlap.proof_scope is None
    assert seen == all_overlap_pairs(snapshot), "overlapOverviewComplete = true: усі пари PLACEABLE-занять"


def has_clean_alternative(snapshot, pair_ids):
    """Незалежна перевірка перебором (П-1): є повний вибір без однієї з пари, де група дисципліни виключеного заняття
    не має жодної накладки з рештою вибору. Накладки між іншими дисциплінами допускаються."""
    lessons = lessons_by_id(snapshot)
    for selection in all_selections(snapshot):
        groups = list(selection.values())
        present = selection_lesson_ids(snapshot, groups)
        conflicting = {i for pair_conflict in selection_conflicts(snapshot, groups) for i in pair_conflict}
        for excluded in pair_ids - present:
            group = next(g for g in snapshot.groups if g.id == selection[lessons[excluded].discipline_id])
            if not set(group.lesson_ids) & conflicting:
                return True
    return False


def check_inevitability_rules_and_proofs(example, result):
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
            assert overlap.proof_scope != "FULL_PLAN"
        if not pair <= in_scope:
            assert overlap.is_inevitable is None and overlap.proof_scope is None, "поза областю перевірки"
        if overlap.is_inevitable is True:
            assert overlap.proof_scope == ("FULL_PLAN" if result.coverage == "FULL" else "VERIFIED_SUBSET")
            assert all(pair <= selection_lesson_ids(snapshot, list(s.values())) for s in selections)
            # Issue #210: за PARTIAL `true` лише для пари, чиї дисципліни не мають неперевірених груп.
            lessons = lessons_by_id(snapshot)
            for lesson_id in pair:
                discipline = lessons[lesson_id].discipline_id
                assert all(g.status == "COMPLETE" for g in snapshot.groups if g.discipline_id == discipline)
        if overlap.is_inevitable is False:
            avoiding = [s for s in selections if not pair <= selection_lesson_ids(snapshot, list(s.values()))]
            if result.outcome == "COMPATIBLE_SELECTION_FOUND":
                avoiding = [s for s in avoiding if not selection_conflicts(snapshot, list(s.values()))]
            else:
                # Без спільного рішення `false` доводиться лише локально (П-1): потрібна чиста альтернативна група.
                assert has_clean_alternative(snapshot, pair), "false без рішення вимагає групи, допустимої за П-1"
            assert avoiding, "false вимагає перевіреної комбінації без цієї пари"
        if result.outcome == "COMPATIBLE_SELECTION_FOUND" and result.coverage == "FULL":
            assert overlap.is_inevitable is not True


def check_discipline_and_group_consistency(example, result):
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


def check_global_feasibility(example, result):
    """За спільного рішення FEASIBLE ⇔ група входить до якогось повного сумісного вибору (domain-model.md §6.1)."""
    expected = feasible_group_ids(example.snapshot)
    actual = {g.group_id for g in result.group_categories if g.compatibility == "FEASIBLE"}
    assert actual == expected
    for g in result.group_categories:
        if g.compatibility == "NOT_FEASIBLE":
            assert g.group_id not in expected


def check_contexts_and_packages(example, result):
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
            assert all(c.proof_scope != "FULL_PLAN" for c in package.remaining_conflicts)


def check_warnings(example, result):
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


def check_no_internal_selection_or_example_plan(example, result):
    fields = {name for name in vars(result)}
    assert {"current_selection", "example_kind", "resulting_selection"}.isdisjoint(fields)
    for package in result.linked_packages:
        assert not hasattr(package, "resulting_selection")
        assert not hasattr(package, "reference_selection")
    for analysis in result.group_categories:
        assert not hasattr(analysis, "reference_selection")


def check_internal_group_conflict_warning(example, result):
    snapshot = example.snapshot
    codes = [w.code for w in result.warnings]
    internal = {
        discipline_id
        for o in result.calendar_overlaps
        if o.kind == "INTERNAL_GROUP"
        for discipline_id in (lessons_by_id(snapshot)[o.lesson_ids[0]].discipline_id,)
    }
    assert ("CHECK_INTERNAL_GROUP_CONFLICT" in codes) == bool(internal)
    if internal:
        assert warning_ids(result, "CHECK_INTERNAL_GROUP_CONFLICT") == internal
