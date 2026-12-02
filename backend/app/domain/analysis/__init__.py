"""Ядро аналізу сумісності (Епік 3). Чисті функції без БД, сервісів і HTTP (Епік 3 §6.2).

Сигнатуру вхідної точки зафіксовано в 3.1, щоб тести 3.2 писалися до реалізації.
Зведено: область перевірки, пошук спільного рішення, допустимість груп і категорії (3.4); `calendarOverlaps` (3.3);
локальний розбір П-1 за відсутності спільного рішення, `isInevitable` і таймаут (3.5); орієнтири запису (3.7).
Остаточне приймання `analyze` — 3.8 (docs/epics/03-analysis.md §2, §10).
"""

from app.domain.analysis.calendar_overlaps import calendar_overlaps
from app.domain.analysis.categories import Categorization, categorize
from app.domain.analysis.fixed import find_fixed_lessons, with_fixed_groups
from app.domain.analysis.forced import forced_conflicts
from app.domain.analysis.hints import registration_hints
from app.domain.analysis.inevitability import Inevitability
from app.domain.analysis.local import categorize_local
from app.domain.analysis.model import AnalysisResult, AnalysisSnapshot, Deadline
from app.domain.analysis.scope import Scope, build_scope
from app.domain.analysis.search import DeadlineExceeded, SelectionSearch
from app.schemas.analysis import (
    AnalysisScopeKind,
    CalendarOverlapDTO,
    Compatibility,
    DisciplineAnalysis,
    GroupAnalysis,
    ReferenceSelectionItem,
    ResultWarning,
)

__all__ = ["AnalysisResult", "AnalysisSnapshot", "Deadline", "analyze"]


def analyze(snapshot: AnalysisSnapshot, scope: AnalysisScopeKind, deadline: Deadline) -> AnalysisResult:
    # `scope` (FULL / VERIFIED_SUBSET) обирає студент, а відмову INPUT_INCOMPLETE для FULL за неповних даних
    # перевіряє сервіс до виклику ядра (3.6, api.md §7). Ядро однаково будує область перевірки з даних знімка:
    # у межі висновку потрапляють лише повні підтверджені групи, тож параметр на обчислення не впливає.
    del scope
    # Заняття дисциплін без вибору групи — фіксовані: службова група бере участь у пошуку й неминучості (fixed.py).
    fixed = find_fixed_lessons(snapshot)
    area = build_scope(snapshot, fixed)
    working = with_fixed_groups(snapshot, fixed)
    group_discipline = {g.id: g.discipline_id for g in snapshot.groups}
    found_groups: dict[str, int] = {}
    for group in snapshot.groups:
        found_groups[group.discipline_id] = found_groups.get(group.discipline_id, 0) + 1

    search: SelectionSearch | None = None
    inevitability = Inevitability(working, area)
    categorization: Categorization
    try:
        search = SelectionSearch(working, area, deadline)
        reference = search.classify_groups()
        # F = ∅ доведено повним пошуком: локальний розбір П-1 (domain-model.md §7), інакше — глобальні категорії.
        if reference is None:
            categorization = categorize_local(search, area, inevitability, found_groups)
        else:
            categorization = categorize(search, area, reference, group_discipline, found_groups)
    except DeadlineExceeded:
        # Пошук має пріоритет у бюджеті: факт існування рішення важливіший за перетини (api.md §8 «TIMED_OUT»).
        # Дедлайн тут уже спливлий, тож огляд, як правило, порожній і неповний (`[]`, `False`); виклик лишено, щоб
        # прапорець відображав фактичний стан (немає пар-кандидатів — огляд повний), а не припущення.
        overlaps, overview_complete = calendar_overlaps(working, deadline)
        return _timed_out(
            snapshot,
            area,
            search,
            group_discipline,
            found_groups,
            _without_fixed_groups(overlaps, fixed.group_ids),
            overview_complete,
        )

    # Огляд перетинів — після пошуку, з бюджетом, що лишився. COMPLETED вимагає overlapOverviewComplete = true
    # (api.md §8), тож недолічений огляд дає TIMED_OUT, а не підмінений повний результат.
    overlaps, overview_complete = calendar_overlaps(working, deadline)
    if not overview_complete:
        return _timed_out(
            snapshot,
            area,
            search,
            group_discipline,
            found_groups,
            _without_fixed_groups(overlaps, fixed.group_ids),
            overview_complete,
        )
    # Без спільного рішення (reference = None) усувність пари доводиться локально (П-1): потрібні групи з
    # compatibility = FEASIBLE; за наявності рішення вони не використовуються.
    admissible = (
        frozenset()
        if reference is not None
        else frozenset(g for g, a in categorization.group_categories.items() if a.compatibility == "FEASIBLE")
    )
    overlaps = inevitability.apply(overlaps, reference, admissible)

    groups = dict(categorization.group_categories)
    groups.update(_outside_search(snapshot, area))
    disciplines = categorization.discipline_analysis + _not_classified(snapshot, area, found_groups)
    forced = forced_conflicts(working, area, inevitability, overlaps) if reference is None else []
    overlaps = _without_fixed_groups(overlaps, fixed.group_ids)

    warnings = _common_warnings(snapshot, area, group_discipline, overlaps, overview_complete)
    singles = sorted({g.discipline_id for g in groups.values() if g.replacement_type == "SINGLE"})
    if len(singles) >= 2:
        warnings.append(
            ResultWarning(
                code="SINGLE_REPLACEMENTS_NOT_COMPOSABLE",
                discipline_ids=singles,
                message="Окремі заміни різних дисциплін перевірено поодинці; разом вони можуть бути несумісні.",
            )
        )
    local = reference is None
    if local:
        warnings += _local_warnings(area)
    return AnalysisResult(
        outcome="NO_COMPATIBLE_SOLUTION" if local else "COMPATIBLE_SELECTION_FOUND",
        coverage=area.coverage,
        classification_complete=True,
        timed_out=False,
        scope=area.dto(),
        discipline_analysis=sorted(disciplines, key=lambda d: d.discipline_id),
        group_categories=[groups[g] for g in sorted(groups)],
        linked_packages=categorization.linked_packages,
        calendar_overlaps=overlaps,
        overlap_overview_complete=overview_complete,
        forced_conflicts=forced,
        warnings=_sorted_warnings(warnings),
        reference_selection=categorization.reference_selection + _reference_without_choice(area),
        # Орієнтири запису лише за спільного рішення й завершеного аналізу (api.md §8): тут результат завершений
        # (таймаути вище повертають `_timed_out`), тож умова зводиться до відсутності локального розбору П-1.
        registration_guide=[] if local else registration_hints(area.coverage, disciplines, list(groups.values())),
    )


def _without_fixed_groups(
    overlaps: list[CalendarOverlapDTO], fixed_group_ids: frozenset[str]
) -> list[CalendarOverlapDTO]:
    """Службових груп немає в каталозі: з `jointGroupIds` вони прибираються (fixed.py)."""
    if not fixed_group_ids:
        return overlaps
    return [
        o.model_copy(update={"joint_group_ids": [g for g in o.joint_group_ids if g not in fixed_group_ids]})
        for o in overlaps
    ]


def _outside_search(snapshot: AnalysisSnapshot, area: Scope) -> dict[str, GroupAnalysis]:
    """Групи поза пошуком: неповні — UNCHECKED; групи дисциплін без вибору групи не перевірялися."""
    unchecked = set(area.unchecked_groups)
    no_choice = set(area.no_choice)
    result: dict[str, GroupAnalysis] = {}
    for group in snapshot.groups:
        compatibility: Compatibility
        if group.id in unchecked:
            compatibility = "UNCHECKED"
        elif group.discipline_id in no_choice:
            compatibility = "UNDETERMINED"
        else:
            continue
        result[group.id] = GroupAnalysis(
            group_id=group.id,
            discipline_id=group.discipline_id,
            compatibility=compatibility,
            replacement_type=None,
            single_replacement=None,
            package_ids=[],
        )
    return result


def _not_classified(snapshot: AnalysisSnapshot, area: Scope, found: dict[str, int]) -> list[DisciplineAnalysis]:
    """Дисципліни без вибору групи (NO_GROUP_CHOICE) і невраховані (UNVERIFIED) — без категорії."""
    result = []
    for discipline in area.no_choice:
        result.append(
            DisciplineAnalysis(
                discipline_id=discipline,
                classification_mode="NONE",
                category=None,
                qualification="NO_GROUP_CHOICE",
                found_group_count=found.get(discipline, 0),
                admissible_group_count=None,
                explanation=(
                    "Вибір групи не потрібен (підтверджено студентом); заняття дисципліни враховано як обов'язкові "
                    "в кожному виборі."
                    if discipline in area.fixed_groups
                    else "Планових занять немає (підтверджено студентом), вибір групи не потрібен."
                ),
            )
        )
    for discipline in area.unaccounted:
        result.append(
            DisciplineAnalysis(
                discipline_id=discipline,
                classification_mode="NONE",
                category=None,
                qualification="UNVERIFIED",
                found_group_count=found.get(discipline, 0),
                admissible_group_count=None,
                explanation="Немає жодної повної підтвердженої групи: дисципліну не враховано в перевірці.",
            )
        )
    return result


def _reference_without_choice(area: Scope) -> list[ReferenceSelectionItem]:
    return [
        ReferenceSelectionItem(discipline_id=d, group_id=None, reason="NO_SCHEDULED_CLASSES") for d in area.no_choice
    ] + [ReferenceSelectionItem(discipline_id=d, group_id=None, reason="UNACCOUNTED") for d in area.unaccounted]


def _common_warnings(
    snapshot: AnalysisSnapshot,
    area: Scope,
    group_discipline: dict[str, str],
    overlaps: list[CalendarOverlapDTO],
    overview_complete: bool,
) -> list[ResultWarning]:
    warnings = []
    if area.coverage == "PARTIAL":
        warnings.append(
            ResultWarning(
                code="PARTIAL_DATA",
                discipline_ids=area.partial_data_discipline_ids(group_discipline),
                message="Дані неповні: висновки стосуються лише перевіреної частини.",
            )
        )
    lesson_discipline = {lesson.id: lesson.discipline_id for lesson in snapshot.lessons}
    internal = sorted({lesson_discipline[o.lesson_ids[0]] for o in overlaps if o.kind == "INTERNAL_GROUP"})
    if internal:
        warnings.append(
            ResultWarning(
                code="CHECK_INTERNAL_GROUP_CONFLICT",
                discipline_ids=internal,
                message="Обов'язкові заняття однієї групи збігаються за часом: перевірте дані цих дисциплін.",
            )
        )
    if not overview_complete:
        # Відсутність пари в calendarOverlaps тоді не доводить відсутності перетину.
        warnings.append(
            ResultWarning(
                code="OVERLAP_OVERVIEW_NOT_FINISHED",
                discipline_ids=[],
                message="Перевірку календарних перетинів не завершено.",
            )
        )
    return warnings


def _local_warnings(area: Scope) -> list[ResultWarning]:
    """Попередження за відсутності спільного рішення (api.md §8 «ResultWarning», рішення Т1 23.11)."""
    warnings = [
        ResultWarning(
            code="LOCAL_CLASSIFICATION",
            discipline_ids=[d for d in area.included if d not in area.fixed_groups],
            message="Спільного сумісного набору немає: категорії визначено локально за П-1 і не гарантують "
            "сумісності всього розкладу.",
        )
    ]
    if area.coverage == "PARTIAL":
        warnings.append(
            ResultWarning(
                code="NO_SOLUTION_IN_SCOPE",
                discipline_ids=[d for d in area.included if d not in area.fixed_groups],
                message="У перевіреній частині спільного сумісного набору немає; для всього ІНП це не доведено.",
            )
        )
    return warnings


def _sorted_warnings(warnings: list[ResultWarning]) -> list[ResultWarning]:
    return sorted(warnings, key=lambda w: w.code)


def _timed_out(
    snapshot: AnalysisSnapshot,
    area: Scope,
    search: SelectionSearch | None,
    group_discipline: dict[str, str],
    found: dict[str, int],
    overlaps: list[CalendarOverlapDTO],
    overview_complete: bool,
) -> AnalysisResult:
    """Бюджет вичерпано: публікуються лише доведені знахідки (api.md §8 «TIMED_OUT»).

    Обов'язковий мінімум зрізу (Епік 3 §6.5): без категорій, пакетів і `NO_COMPATIBLE_SOLUTION`; локальні знахідки
    П-1 до таймауту не публікуються. Проміжні `details` — «Якщо лишиться час».
    """
    # search = None, якщо бюджет вичерпано ще під час підготовки пошуку: доведених знахідок тоді немає.
    found_any = search.found_any if search is not None else False
    feasible = search.feasible if search is not None else set()
    # NOT_FEASIBLE публікується лише за доведеного існування спільного рішення.
    not_feasible = search.not_feasible if search is not None and found_any else set()
    groups: dict[str, GroupAnalysis] = _outside_search(snapshot, area)
    for discipline in area.included:
        if discipline in area.fixed_groups:
            continue
        for group in area.complete_groups[discipline]:
            compatibility: Compatibility
            if group in feasible:
                compatibility = "FEASIBLE"
            elif group in not_feasible:
                compatibility = "NOT_FEASIBLE"
            else:
                compatibility = "UNDETERMINED"
            groups[group] = GroupAnalysis(
                group_id=group,
                discipline_id=discipline,
                compatibility=compatibility,
                replacement_type=None,
                single_replacement=None,
                package_ids=[],
            )
    disciplines = [
        DisciplineAnalysis(
            discipline_id=d,
            classification_mode="NONE",
            category=None,
            qualification="NOT_FINISHED",
            found_group_count=found.get(d, 0),
            admissible_group_count=None,
            explanation="Перевірку не завершено в межах часу обчислення.",
        )
        for d in area.included
        if d not in area.fixed_groups
    ] + _not_classified(snapshot, area, found)
    warnings = _common_warnings(snapshot, area, group_discipline, overlaps, overview_complete)
    warnings.append(ResultWarning(code="TIME_LIMIT", discipline_ids=[], message="Час обчислення вичерпано."))
    return AnalysisResult(
        outcome="COMPATIBLE_SELECTION_FOUND" if found_any else "UNDETERMINED",
        coverage=area.coverage,
        classification_complete=False,
        timed_out=True,
        scope=area.dto(),
        discipline_analysis=sorted(disciplines, key=lambda d: d.discipline_id),
        group_categories=[groups[g] for g in sorted(groups)],
        calendar_overlaps=overlaps,
        overlap_overview_complete=overview_complete,
        warnings=_sorted_warnings(warnings),
    )
