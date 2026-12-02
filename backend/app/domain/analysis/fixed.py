"""Фіксовані заняття: заняття дисциплін без вибору групи (`NO_SCHEDULED_CLASSES`) — рішення Т1, 2026-12-02.

Студент позначає дисципліну «Немає планових занять», коли вибирати групу не потрібно (наприклад, лише лекція без
практичних). Групи й заняття при цьому не видаляються (епік 2 §6.2), а лекція все одно існує в календарі й може
перетинатися з іншими. Тому її заняття з відомими день, час і тижнями вважаються обов'язковими в кожному виборі.

Реалізація: для такої дисципліни будується службова група з усіма її відомими заняттями, що бере участь у пошуку,
категоризації та неминучості, як звичайна єдина група. Вона не є сутністю DTO: її немає в каталозі, `groupCategories`,
умовах і опорному виборі. Дисципліна лишається `NO_GROUP_CHOICE`, без категорії.

Заняття без відомих дня, часу чи тижнів у службову групу не входять і перетинів не дають: ні наявність, ні відсутність
перетину для них не стверджується (НП-2), тож покриття стає `PARTIAL`, а дисципліна потрапляє до `PARTIAL_DATA`.
"""

from dataclasses import dataclass

from app.domain.analysis.model import AnalysisSnapshot, GroupSnapshot, LessonSnapshot

_PREFIX = "fixed:"


def fixed_group_id(discipline_id: str) -> str:
    return f"{_PREFIX}{discipline_id}"


def _known(lesson: LessonSnapshot) -> bool:
    return (
        lesson.placement == "PLACEABLE"
        and lesson.day is not None
        and lesson.start_time is not None
        and lesson.end_time is not None
        and lesson.weeks is not None
    )


@dataclass(frozen=True)
class FixedLessons:
    # Службові групи: discipline_id → група з усіма відомими заняттями дисципліни.
    groups: tuple[GroupSnapshot, ...] = ()
    # Дисципліни без вибору групи, у яких є заняття з невідомими координатами.
    incomplete: tuple[str, ...] = ()

    @property
    def group_ids(self) -> frozenset[str]:
        return frozenset(g.id for g in self.groups)

    @property
    def discipline_ids(self) -> frozenset[str]:
        return frozenset(g.discipline_id for g in self.groups)


def find_fixed_lessons(snapshot: AnalysisSnapshot) -> FixedLessons:
    groups: list[GroupSnapshot] = []
    incomplete: list[str] = []
    for discipline in sorted(snapshot.disciplines, key=lambda d: d.id):
        if discipline.status != "NO_SCHEDULED_CLASSES":
            continue
        own = [lesson for lesson in snapshot.lessons if lesson.discipline_id == discipline.id]
        known = sorted(lesson.id for lesson in own if _known(lesson))
        if len(known) < len(own):
            incomplete.append(discipline.id)
        if known:
            groups.append(
                GroupSnapshot(
                    id=fixed_group_id(discipline.id),
                    discipline_id=discipline.id,
                    status="COMPLETE",
                    lesson_ids=tuple(known),
                )
            )
    return FixedLessons(groups=tuple(groups), incomplete=tuple(incomplete))


def with_fixed_groups(snapshot: AnalysisSnapshot, fixed: FixedLessons) -> AnalysisSnapshot:
    """Знімок зі службовими групами: ним користуються пошук, категоризація й неминучість (не каталог і не DTO)."""
    if not fixed.groups:
        return snapshot
    return AnalysisSnapshot(
        disciplines=snapshot.disciplines, groups=snapshot.groups + fixed.groups, lessons=snapshot.lessons
    )
