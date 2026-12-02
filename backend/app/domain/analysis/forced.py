"""Неминучий за будь-якої групи — `forcedConflicts` (рішення Т1, 2026-12-02; domain-model.md §9; api.md §8).

Дисципліна D має щонайменше дві повні групи, і кожна з них перетинається із заняттям, що входить до кожного повного
вибору (спільна лекція іншої дисципліни, заняття її єдиної групи, фіксоване заняття дисципліни без вибору групи).
Тоді накладки не уникнути вибором групи D: заміна групи лише змінює, з ким студент перетинається. Окремі пари при
цьому лишаються `isInevitable = null` (кожну усувають заміною групи, але заміна створює інший перетин); блок
подає їх разом по групах. Пара, обидва заняття якої входять до кожного вибору, тут не повторюється: вона вже
`isInevitable = true`. Заняття самої D, обов'язкові для всіх її груп, у блок не входять з тієї ж причини.

Висновок стосується лише пар, які знайдено в `calendarOverlaps`, тож робиться після завершеного огляду перетинів.
За PARTIAL він хибний, якщо в D чи в дисципліні заняття-контексту є неперевірена група (вона могла б уникнути
перетину), тож тоді блок не будується; інакше доведення обмежене перевіреною частиною (`VERIFIED_SUBSET`).
Спільного сумісного рішення за наявності блоку немає (кожен вибір містить конфлікт).
"""

from app.domain.analysis.inevitability import Inevitability
from app.domain.analysis.model import AnalysisSnapshot
from app.domain.analysis.scope import Scope
from app.schemas.analysis import CalendarOverlapDTO, ForcedConflict, ForcedConflictGroup, ProofScope

_EXPLANATION = (
    "Кожна група цієї дисципліни перетинається із заняттям, обов'язковим за будь-якого вибору: уникнути накладки "
    "заміною групи неможливо, можна лише обрати, з ким перетинатися."
)
_PARTIAL_NOTE = " Лише для перевіреної частини: неперевірені групи й дисципліни решти ІНП ці дисципліни не змінюють."


def forced_conflicts(
    snapshot: AnalysisSnapshot,
    scope: Scope,
    inevitability: Inevitability,
    overlaps: list[CalendarOverlapDTO],
) -> list[ForcedConflict]:
    full = scope.coverage == "FULL"
    proof: ProofScope = "FULL_PLAN" if full else "VERIFIED_SUBSET"
    lessons_of = {g.id: set(g.lesson_ids) for g in snapshot.groups}
    lesson_discipline = {lesson.id: lesson.discipline_id for lesson in snapshot.lessons}
    unchecked_groups = set(scope.unchecked_groups)
    unchecked = {g.discipline_id for g in snapshot.groups if g.id in unchecked_groups}
    cross = [o for o in overlaps if o.kind == "CROSS_DISCIPLINE"]

    result: list[ForcedConflict] = []
    for discipline in scope.included:
        groups = scope.complete_groups[discipline]
        if discipline in scope.fixed_groups or len(groups) < 2 or (not full and discipline in unchecked):
            continue
        per_group: list[ForcedConflictGroup] = []
        for group in groups:
            pairs: set[tuple[str, str]] = set()
            for overlap in cross:
                first, second = overlap.lesson_ids
                for own, other in ((first, second), (second, first)):
                    if (
                        lesson_discipline[own] == discipline
                        and own in lessons_of[group]
                        and not inevitability.in_every_selection(own)
                        and inevitability.in_every_selection(other)
                        and (full or lesson_discipline[other] not in unchecked)
                    ):
                        pairs.add(overlap.lesson_ids)
            if not pairs:
                break
            per_group.append(ForcedConflictGroup(group_id=group, overlap_lesson_ids=sorted(pairs)))
        else:
            result.append(
                ForcedConflict(
                    discipline_id=discipline,
                    groups=per_group,
                    proof_scope=proof,
                    explanation=_EXPLANATION + ("" if full else _PARTIAL_NOTE),
                )
            )
    return result
