"""Локальне правило П-1 за відсутності спільного рішення (domain-model.md §7; requirements.md П-1, НП-10;
api.md §8; Епік 3 §6.5).

Цільова група локально допустима, якщо існує вибір по одній COMPLETE-групі всіх інших врахованих дисциплін, у
якому її обов'язкові заняття не конфліктують між собою й із заняттями вибраних груп. Конфлікти між іншими
дисциплінами (зокрема внутрішня накладка іншої групи) дозволені й лишаються видимими, тож умова розкладається
по дисциплінах: група без внутрішньої накладки й у кожній іншій врахованій дисципліні є група без накладки з нею.

Категорії — ті самі назви з `classificationMode = LOCAL`; висновок стосується лише цільової дисципліни й не
означає сумісності всього плану. Опорний контекст — детермінований і внутрішній: він не віддається в публічний DTO.
"""

from dataclasses import dataclass
from itertools import combinations

from app.domain.analysis.categories import Categorization, conditions, package_id
from app.domain.analysis.inevitability import Inevitability
from app.domain.analysis.overlap import lessons_overlap
from app.domain.analysis.scope import Scope
from app.domain.analysis.search import Selection, SelectionSearch
from app.schemas.analysis import (
    ChangePackage,
    Compatibility,
    ConflictDTO,
    DisciplineAnalysis,
    DisciplineCategory,
    GroupAnalysis,
    GroupChange,
    ProofScope,
    Qualification,
    ReferenceSelectionItem,
    SingleReplacementContext,
)

_SUFFIX = " — локально за П-1"


def categorize_local(
    search: SelectionSearch,
    scope: Scope,
    inevitability: Inevitability,
    found_groups: dict[str, int],
) -> Categorization:
    proof: ProofScope = "FULL_PLAN" if scope.coverage == "FULL" else "VERIFIED_SUBSET"
    admissible = {
        d: [g for g in scope.complete_groups[d] if _locally_admissible(search, scope, d, g)] for d in scope.included
    }
    reference = _reference(search, scope, admissible)
    result = Categorization()

    fixed = scope.fixed_disciplines
    for discipline in scope.included:
        if discipline in fixed:
            continue  # службова група бере участь у пошуку, але не має власних категорій (fixed.py)
        has_linked = False
        for group in scope.complete_groups[discipline]:
            search.check_deadline()
            if group not in admissible[discipline]:
                result.group_categories[group] = _group(group, discipline, "NOT_FEASIBLE")
                continue
            if group == reference[discipline]:
                result.group_categories[group] = _group(group, discipline, "FEASIBLE")
                continue
            others = {d: g for d, g in reference.items() if d != discipline}
            if not any(search.groups_conflict(group, g) for g in others.values()):
                context = SingleReplacementContext(
                    from_group_id=reference[discipline],
                    to_group_id=group,
                    mode="LOCAL",
                    conditions=conditions(reference, exclude={discipline, *fixed}),
                    proof_scope=proof,
                    explanation=(
                        "Локально за П-1: заміна лише цієї групи усуває накладки цільової дисципліни за груп, "
                        "зазначених в умовах; конфлікти між іншими дисциплінами можуть лишатися. "
                        "Сумісності всього плану це не означає."
                    ),
                )
                result.group_categories[group] = GroupAnalysis(
                    group_id=group,
                    discipline_id=discipline,
                    compatibility="FEASIBLE",
                    replacement_type="SINGLE",
                    single_replacement=context,
                    package_ids=[],
                )
            else:
                package = _package(search, scope, inevitability, reference, discipline, group, proof, fixed)
                result.linked_packages.append(package)
                result.group_categories[group] = GroupAnalysis(
                    group_id=group,
                    discipline_id=discipline,
                    compatibility="FEASIBLE",
                    replacement_type="LINKED",
                    single_replacement=None,
                    package_ids=[package.id],
                )
                has_linked = True
        internal = any(g in search.internal_conflict for g in scope.complete_groups[discipline])
        blocked = any(g not in search.internal_conflict for g in scope.complete_groups[discipline])
        result.discipline_analysis.append(
            _discipline_analysis(
                discipline,
                len(admissible[discipline]),
                has_linked,
                scope,
                found_groups.get(discipline, 0),
                _NoFreeGroupReasons(internal=internal, blocked_by_other=blocked),
            )
        )

    result.reference_selection = [
        ReferenceSelectionItem(discipline_id=d, group_id=reference[d], reason="REFERENCE")
        for d in scope.included
        if d not in fixed
    ]
    return result


def _locally_admissible(search: SelectionSearch, scope: Scope, discipline: str, group: str) -> bool:
    search.check_deadline()
    if group in search.internal_conflict:
        return False
    return all(
        any(not search.groups_conflict(group, candidate) for candidate in scope.complete_groups[other])
        for other in scope.included
        if other != discipline
    )


def _reference(search: SelectionSearch, scope: Scope, admissible: dict[str, list[str]]) -> Selection:
    """Детермінований внутрішній опорний контекст (domain-model.md §6.3, §7).

    Дисципліни — за id. Для кожної береться локально допустима група (якщо є, інакше COMPLETE-група) з найменшою
    кількістю накладок з уже обраними опорними групами; за рівності — найменший id. Тип заміни (SINGLE чи LINKED)
    і категорія INDEPENDENT / LINKED визначаються відносно цього контексту, як і в глобальному режимі (§6.3):
    інший опорний контекст міг би дати інший тип для тих самих допустимих груп; допустимість групи від нього
    не залежить.
    """
    reference: Selection = {}
    for discipline in scope.included:
        search.check_deadline()
        options = admissible[discipline] or list(scope.complete_groups[discipline])
        reference[discipline] = min(
            options, key=lambda g: (sum(search.groups_conflict(g, chosen) for chosen in reference.values()), g)
        )
    return reference


def _package(
    search: SelectionSearch,
    scope: Scope,
    inevitability: Inevitability,
    reference: Selection,
    discipline: str,
    group: str,
    proof: ProofScope,
    fixed: frozenset[str],
) -> ChangePackage:
    """Один перевірений локальний пакет: цільова група й для кожної іншої дисципліни група без накладки з нею
    (спершу опорна). Мінімальність чи єдиність пакета не стверджуються."""
    after: Selection = {discipline: group}
    for other in scope.included:
        if other == discipline:
            continue
        search.check_deadline()
        options = [reference[other], *[g for g in scope.complete_groups[other] if g != reference[other]]]
        free = next((g for g in options if not search.groups_conflict(group, g)), None)
        # Група локально допустима, тож така група існує: None означав би помилку обчислення, а не висновок.
        if free is None:
            raise RuntimeError("Для локально допустимої групи не знайдено групи без накладки")
        after[other] = free
    changed = sorted(d for d in after if after[d] != reference[d])
    changes = [GroupChange(discipline_id=d, from_group_id=reference[d], to_group_id=after[d]) for d in changed]
    return ChangePackage(
        id=package_id(group, changes),
        target_discipline_id=discipline,
        target_group_id=group,
        mode="LOCAL",
        proof_scope=proof,
        changes=changes,
        conditions=conditions(reference, exclude={*changed, *fixed}),
        remaining_conflicts=_remaining_conflicts(search, inevitability, after, proof),
        is_example=True,
        explanation=(
            "Локально за П-1, приклад перевіреного пакета: після змін із пакета заняття цільової групи не мають "
            "накладок за груп, зазначених в умовах; конфлікти, що лишилися, перелічено. "
            "Сумісності всього плану це не означає."
        ),
    )


def _remaining_conflicts(
    search: SelectionSearch, inevitability: Inevitability, selection: Selection, proof: ProofScope
) -> list[ConflictDTO]:
    """Усі конфлікти обов'язкових разом занять після пакета (api.md §8 `ConflictDTO`)."""
    lessons = {lesson.id: lesson for g in selection.values() for lesson in search.lessons_of(g)}
    conflicts = []
    for first, second in combinations(sorted(lessons), 2):
        search.check_deadline()
        window = lessons_overlap(lessons[first], lessons[second])
        if window is None:
            continue
        inevitable = inevitability.pair_is_inevitable(first, second)
        conflicts.append(
            ConflictDTO(
                lesson_ids=(first, second),
                day=window.day,
                overlap_start_time=window.start_time,
                overlap_end_time=window.end_time,
                weeks=list(window.weeks),
                is_inevitable=True if inevitable else None,
                proof_scope=proof,
                explanation=(
                    "Неминучий конфлікт: ці заняття входять до кожної повної комбінації."
                    + (
                        ""
                        if proof == "FULL_PLAN"
                        else " Лише для перевіреної частини: їхні дисципліни перевірено повністю."
                    )
                    if inevitable
                    else "Конфлікт лишається після пакета; його неминучість не встановлено."
                ),
            )
        )
    return conflicts


def _group(group: str, discipline: str, compatibility: Compatibility) -> GroupAnalysis:
    return GroupAnalysis(
        group_id=group,
        discipline_id=discipline,
        compatibility=compatibility,
        replacement_type=None,
        single_replacement=None,
        package_ids=[],
    )


@dataclass(frozen=True)
class _NoFreeGroupReasons:
    """Чому групи дисципліни локально недопустимі (НП-10, US-24.2: пояснення називає причину)."""

    internal: bool  # є група, обов'язкові заняття якої накладаються між собою
    blocked_by_other: bool  # є група, що конфліктує з усіма групами принаймні однієї іншої врахованої дисципліни


def _no_free_group_explanation(reasons: _NoFreeGroupReasons) -> str:
    internal = "має обов'язкові заняття, що накладаються між собою"
    blocked = "конфліктує з усіма групами принаймні однієї іншої врахованої дисципліни"
    if reasons.internal and reasons.blocked_by_other:
        cause = f"кожна група або {internal}, або {blocked}"
    else:
        cause = "кожна група " + (internal if reasons.internal else blocked)
    return f"Немає груп без накладок{_SUFFIX}: {cause}. Конкретні пари занять — у перетинах календаря."


def _discipline_analysis(
    discipline: str, admissible: int, has_linked: bool, scope: Scope, found: int, reasons: _NoFreeGroupReasons
) -> DisciplineAnalysis:
    partial = scope.coverage == "PARTIAL"
    category: DisciplineCategory | None
    qualification: Qualification | None = None
    if admissible == 0:
        category = "NO_CONFLICT_FREE_GROUP"
        explanation = _no_free_group_explanation(reasons)
    elif admissible == 1:
        category, qualification = (None, "ONLY_VERIFIED_OPTION") if partial else ("ONLY_COMPATIBLE", None)
        explanation = (
            "Єдина серед перевірених варіантів без накладок цільової дисципліни" if partial else "Єдина сумісна група"
        ) + _SUFFIX
    else:
        category = "LINKED" if has_linked else "INDEPENDENT"
        explanation = (
            "Є кілька груп без накладок цільової дисципліни; щонайменше одна потребує змін груп інших дисциплін"
            if has_linked
            else "Є кілька груп без накладок цільової дисципліни; кожну можна обрати окремо у вказаному контексті"
        ) + _SUFFIX
    if admissible:
        explanation += ". Сумісності всього плану це не означає."
    if partial:
        explanation += " Лише для перевіреної частини."
    return DisciplineAnalysis(
        discipline_id=discipline,
        classification_mode="LOCAL",
        category=category,
        qualification=qualification,
        found_group_count=found,
        admissible_group_count=admissible,
        explanation=explanation,
    )
