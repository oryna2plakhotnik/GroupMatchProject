"""Категорії дисциплін, типи замін і контексти за наявності спільного рішення (domain-model.md §6.2–§6.4;
api.md §8; Епік 3 §6.4).

Опорний вибір — внутрішній детермінований контекст пояснень: він не є вибором користувача й не повертається
публічно. Кожна альтернатива перевіряється відносно нього: SINGLE — заміна лише цільової групи; LINKED — один
перевірений пакет змін (пошук спершу пробує групи опорного вибору, але мінімальність пакета не стверджується).
"""

import uuid
from dataclasses import dataclass, field

from app.domain.analysis.scope import Scope
from app.domain.analysis.search import Selection, SelectionSearch
from app.schemas.analysis import (
    ChangePackage,
    Compatibility,
    DisciplineAnalysis,
    DisciplineCategory,
    GroupAnalysis,
    GroupChange,
    ProofScope,
    Qualification,
    ReferenceSelectionItem,
    ReplacementType,
    SelectionCondition,
    SingleReplacementContext,
)

# Простір імен для детермінованих id пакетів: однаковий вхід дає однакові id (НП-4).
_PACKAGE_NAMESPACE = uuid.UUID("2b0a8c55-7f2e-4f43-9d5c-6b1e3a0f9d21")


@dataclass
class Categorization:
    discipline_analysis: list[DisciplineAnalysis] = field(default_factory=list)
    group_categories: dict[str, GroupAnalysis] = field(default_factory=dict)
    linked_packages: list[ChangePackage] = field(default_factory=list)
    reference_selection: list[ReferenceSelectionItem] = field(default_factory=list)


def categorize(
    search: SelectionSearch,
    scope: Scope,
    reference: Selection,
    group_discipline: dict[str, str],
    found_groups: dict[str, int],
) -> Categorization:
    proof: ProofScope = "FULL_PLAN" if scope.coverage == "FULL" else "VERIFIED_SUBSET"
    result = Categorization()

    fixed = scope.fixed_disciplines
    for discipline in scope.included:
        if discipline in fixed:
            continue  # службова група бере участь у пошуку, але не має власних категорій (fixed.py)
        reference_group = reference[discipline]
        feasible = [g for g in scope.complete_groups[discipline] if g in search.feasible]
        has_linked = False
        for group in scope.complete_groups[discipline]:
            search.check_deadline()
            if group not in search.feasible:
                result.group_categories[group] = _group(group, discipline, "NOT_FEASIBLE")
            elif group == reference_group:
                result.group_categories[group] = _group(group, discipline, "FEASIBLE")
            elif search.compatible({**reference, discipline: group}):
                context = SingleReplacementContext(
                    from_group_id=reference_group,
                    to_group_id=group,
                    mode="GLOBAL",
                    conditions=conditions(reference, exclude={discipline, *fixed}),
                    proof_scope=proof,
                    explanation=(
                        "Групу можна обрати замість опорної без зміни груп інших дисциплін, "
                        "за умови груп, зазначених у поясненні."
                    ),
                )
                result.group_categories[group] = _group(group, discipline, "FEASIBLE", "SINGLE", single=context)
            else:
                package = _package(search, reference, discipline, group, proof, fixed)
                result.linked_packages.append(package)
                result.group_categories[group] = _group(group, discipline, "FEASIBLE", "LINKED", packages=[package.id])
                has_linked = True
        result.discipline_analysis.append(
            _discipline_analysis(discipline, len(feasible), has_linked, scope, found_groups.get(discipline, 0))
        )

    result.reference_selection = [
        ReferenceSelectionItem(discipline_id=d, group_id=reference[d], reason="REFERENCE")
        for d in scope.included
        if d not in fixed
    ]
    return result


def _group(
    group: str,
    discipline: str,
    compatibility: Compatibility,
    replacement: ReplacementType | None = None,
    *,
    single: SingleReplacementContext | None = None,
    packages: list[str] | None = None,
) -> GroupAnalysis:
    return GroupAnalysis(
        group_id=group,
        discipline_id=discipline,
        compatibility=compatibility,
        replacement_type=replacement,
        single_replacement=single,
        package_ids=packages or [],
    )


def conditions(selection: Selection, exclude: set[str]) -> list[SelectionCondition]:
    """Групи незмінюваних врахованих дисциплін контексту (спільне для GLOBAL і LOCAL)."""
    return [SelectionCondition(discipline_id=d, group_id=selection[d]) for d in sorted(selection) if d not in exclude]


def package_id(group: str, changes: list[GroupChange]) -> str:
    """Детермінований id пакета: однаковий вхід дає однакові id (НП-4)."""
    key = group + "|" + ";".join(f"{c.discipline_id}:{c.from_group_id}>{c.to_group_id}" for c in changes)
    return str(uuid.uuid5(_PACKAGE_NAMESPACE, key))


def _package(
    search: SelectionSearch,
    reference: Selection,
    discipline: str,
    group: str,
    proof: ProofScope,
    fixed: frozenset[str] = frozenset(),
) -> ChangePackage:
    """Один перевірений пакет: повний сумісний вибір із цільовою групою.

    Пошук лише спершу пробує групи опорного вибору; найменша кількість змін чи єдиність пакета не стверджуються.
    """
    target = search.find(fixed={discipline: group}, prefer=reference)
    # Група FEASIBLE, тож сумісний вибір із нею доведено існує: None тут означав би помилку пошуку, а не висновок.
    if target is None:
        raise RuntimeError("Для допустимої групи не знайдено сумісного вибору")
    changed = sorted(d for d in target if target[d] != reference[d])
    changes = [GroupChange(discipline_id=d, from_group_id=reference[d], to_group_id=target[d]) for d in changed]
    return ChangePackage(
        id=package_id(group, changes),
        target_discipline_id=discipline,
        target_group_id=group,
        mode="GLOBAL",
        proof_scope=proof,
        changes=changes,
        conditions=conditions(reference, exclude={*changed, *fixed}),
        remaining_conflicts=[],
        is_example=True,
        explanation=(
            "Приклад перевіреного пакета: щоб обрати цю групу за опорного контексту, достатньо змінити групи "
            "інших дисциплін із пакета; пакет перевірено цілком за умови груп, зазначених у поясненні."
        ),
    )


def _discipline_analysis(
    discipline: str, admissible: int, has_linked: bool, scope: Scope, found: int
) -> DisciplineAnalysis:
    partial = scope.coverage == "PARTIAL"
    category: DisciplineCategory | None
    qualification: Qualification | None
    if admissible == 1:
        category, qualification = (None, "ONLY_VERIFIED_OPTION") if partial else ("ONLY_COMPATIBLE", None)
        explanation = (
            "Єдина серед перевірених варіантів — лише для перевіреної частини."
            if partial
            else "Лише одна група цієї дисципліни входить до повного сумісного вибору."
        )
    else:
        category = "LINKED" if has_linked else "INDEPENDENT"
        qualification = None
        explanation = (
            "Є кілька допустимих груп; щонайменше одна з них потребує змін груп інших дисциплін."
            if has_linked
            else "Є кілька допустимих груп; кожну можна обрати окремо у вказаному контексті."
        )
        if partial:
            explanation += " Лише для перевіреної частини."
    return DisciplineAnalysis(
        discipline_id=discipline,
        classification_mode="GLOBAL",
        category=category,
        qualification=qualification,
        found_group_count=found,
        admissible_group_count=admissible,
        explanation=explanation,
    )
