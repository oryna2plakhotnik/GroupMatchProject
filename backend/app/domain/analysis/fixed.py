"""Фіксовані заняття: лекції дисциплін без вибору групи — рішення Т1, 2026-12-02, уточнено за рев'ю PR #202.

Лекція — спільне заняття всіх груп дисципліни (`type = LECTURE`), тож вона обов'язкова в кожному виборі незалежно від
того, яку практичну групу обрано (і чи є вона взагалі). Фіксованими вважаються лекції двох видів дисциплін:

1. позначених «Немає планових занять» (`NO_SCHEDULED_CLASSES`): вибору групи немає, групи й заняття при цьому не
   видаляються (епік 2 §6.2). Практичні наявних груп НЕ фіксовані: вони лишаються альтернативами, яких аналіз не
   вибирає, і в пошук не входять;
2. без жодної повної (COMPLETE) групи й без позначки (`CONFIRMED`): немає груп узагалі (є лише лекція) або всі групи
   неперевірені. Невідомо, чи практичні відсутні, чи їх не розпізнано, тому дисципліна лишається не врахованою
   (`unaccounted`, покриття `PARTIAL`), але відома лекція обов'язкова за будь-якої групи й перевіряється на накладки
   з рештою (рішення Т1, 02.12: так само, коли є лише неперевірені групи).

Реалізація: для такої дисципліни будується службова група з усіма її відомими лекціями, що бере участь у пошуку,
категоризації й неминучості, як звичайна єдина група. Вона не є сутністю DTO: її немає в каталозі, `groupCategories`,
умовах, опорному виборі й `calendarOverlaps` (огляд перетинів будується за знімком без службових груп, тож `kind` і
`jointGroupIds` залежать лише від реальних груп). Дисципліна лишається без категорії.

Лекція без відомих дня, часу чи тижнів у службову групу не входить і перетинів не дає: ні наявність, ні відсутність
перетину для неї не стверджується (НП-2), тож покриття стає `PARTIAL`, а дисципліна потрапляє до `PARTIAL_DATA`.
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
    # Службові групи: discipline_id → група з усіма відомими лекціями дисципліни.
    groups: tuple[GroupSnapshot, ...] = ()
    # Дисципліни з лекціями, у яких є лекції з невідомими координатами.
    incomplete: tuple[str, ...] = ()
    # Дисципліни без груп і без позначки: лекція фіксована, але дисципліна лишається не врахованою (див. вище, п. 2).
    unverified: tuple[str, ...] = ()

    @property
    def group_ids(self) -> frozenset[str]:
        return frozenset(g.id for g in self.groups)

    @property
    def discipline_ids(self) -> frozenset[str]:
        return frozenset(g.discipline_id for g in self.groups)


def find_fixed_lessons(snapshot: AnalysisSnapshot) -> FixedLessons:
    with_complete = {g.discipline_id for g in snapshot.groups if g.status == "COMPLETE"}
    groups: list[GroupSnapshot] = []
    incomplete: list[str] = []
    unverified: list[str] = []
    for discipline in sorted(snapshot.disciplines, key=lambda d: d.id):
        marked = discipline.status == "NO_SCHEDULED_CLASSES"
        if not marked and (discipline.status != "CONFIRMED" or discipline.id in with_complete):
            continue
        own = [
            lesson for lesson in snapshot.lessons if lesson.discipline_id == discipline.id and lesson.type == "LECTURE"
        ]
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
            if not marked:
                unverified.append(discipline.id)
    return FixedLessons(groups=tuple(groups), incomplete=tuple(incomplete), unverified=tuple(unverified))


def with_fixed_groups(snapshot: AnalysisSnapshot, fixed: FixedLessons) -> AnalysisSnapshot:
    """Знімок зі службовими групами: ним користуються пошук, категоризація й неминучість (не каталог і не DTO)."""
    if not fixed.groups:
        return snapshot
    return AnalysisSnapshot(
        disciplines=snapshot.disciplines, groups=snapshot.groups + fixed.groups, lessons=snapshot.lessons
    )
