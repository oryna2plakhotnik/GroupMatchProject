"""Огляд перетинів усіх занять каталогу — `calendarOverlaps` (Епік 3, частина 3.3; domain-model.md §5.3–§5.4).

Охоплює всі пари PLACEABLE-занять, включно з неперевіреними й недопустимими групами. Накладку визначає лише
предикат `lessons_overlap` (`overlap.py`); тут він викликається для пар-кандидатів, відібраних за днем і часом
(повна матриця пар не будується, `overview.md` §8). Відбір кандидатів не має бути вужчим за предикат: він
пропускає лише пари, що точно не можуть перетнутися (наступне заняття починається не раніше кінця поточного).
Лекція — одне заняття з одним ID: сама з собою не порівнюється, пара не дублюється.

`isInevitable` і `proofScope` не встановлюються (`None`): неминучість — окремий висновок частини 3.5.
Бюджет перевіряється перед кожною парою-кандидатом. Після спливу повертаються лише вже перевірені перетини
й `overlapOverviewComplete = False`: відсутність пари тоді не доводить відсутності перетину (api.md §8).

Час усіх PLACEABLE-занять розбирається спільним `minutes_of_day`; некоректний формат дає `ValueError`, його не
приховують. Знімок будує сервіс із уже перевірених нормалізованих даних, тож у штатному запуску помилки немає;
обробка `ValueError` як `INTERNAL_ERROR` — завдання сервісу запуску (3.6, `03-analysis.md` §6.6).
"""

from app.domain.analysis.model import AnalysisSnapshot, Deadline, LessonSnapshot
from app.domain.analysis.overlap import Overlap, lessons_overlap, minutes_of_day
from app.schemas.analysis import CalendarOverlapDTO

_EXPLANATIONS = {
    "CROSS_DISCIPLINE": (
        "Заняття різних дисциплін збігаються за часом. Це конфлікт лише за поєднання відповідних груп; "
        "він не доводить відсутності інших сумісних поєднань."
    ),
    "INTERNAL_GROUP": (
        "Заняття однієї дисципліни, обов'язкові разом для групи, збігаються за часом. Перевірте дані цієї групи."
    ),
    "ALTERNATIVE_GROUPS": (
        "Заняття альтернативних груп однієї дисципліни збігаються за часом. Це не конфлікт спільного відвідування."
    ),
    "FIXED_LECTURES": (
        "Дві лекції однієї дисципліни без груп збігаються за часом. Вони обов'язкові за будь-якого вибору, "
        "тож це реальний перетин обов'язкових занять: перевірте дані цієї дисципліни."
    ),
}


def calendar_overlaps(snapshot: AnalysisSnapshot, deadline: Deadline) -> tuple[list[CalendarOverlapDTO], bool]:
    """Перетини пар PLACEABLE-занять і прапорець `overlapOverviewComplete` (`True` лише після перевірки всіх пар)."""
    groups_of_lesson: dict[str, set[str]] = {}
    for group in snapshot.groups:
        for lesson_id in group.lesson_ids:
            groups_of_lesson.setdefault(lesson_id, set()).add(group.id)

    by_day: dict[int, list[tuple[int, int, LessonSnapshot]]] = {}
    for lesson in snapshot.lessons:
        if lesson.placement != "PLACEABLE" or lesson.day is None:
            continue
        if lesson.start_time is None or lesson.end_time is None:
            continue
        start, end = minutes_of_day(lesson.start_time), minutes_of_day(lesson.end_time)
        by_day.setdefault(lesson.day, []).append((start, end, lesson))

    overlaps: list[CalendarOverlapDTO] = []
    for day in sorted(by_day):
        # Порядок за початком, потім за ID: результат не залежить від порядку входу.
        entries = sorted(by_day[day], key=lambda e: (e[0], e[1], e[2].id))
        for i, (_, end_i, first) in enumerate(entries):
            for start_j, _, second in entries[i + 1 :]:
                if start_j >= end_i:
                    break  # наступні заняття починаються не раніше: суміжні заняття не конфліктують
                if deadline.expired():
                    return _ordered(overlaps), False
                window = lessons_overlap(first, second)
                if window is not None:
                    overlaps.append(_build(first, second, window, groups_of_lesson))

    return _ordered(overlaps), True


def _build(
    first: LessonSnapshot,
    second: LessonSnapshot,
    window: Overlap,
    groups_of_lesson: dict[str, set[str]],
) -> CalendarOverlapDTO:
    lesson_ids = (first.id, second.id) if first.id < second.id else (second.id, first.id)
    joint = sorted(groups_of_lesson.get(first.id, set()) & groups_of_lesson.get(second.id, set()))
    if first.discipline_id != second.discipline_id:
        kind = "CROSS_DISCIPLINE"
        joint = []
    elif joint:
        kind = "INTERNAL_GROUP"
    elif first.type == "LECTURE" and second.type == "LECTURE":
        # Лекція належить усім групам дисципліни: без спільної групи обидві лекції могли лишитися лише в дисципліни
        # без груп (фіксовані лекції) — вони обов'язкові за будь-якого вибору, а не альтернативні (issue #205).
        kind = "FIXED_LECTURES"
    else:
        kind = "ALTERNATIVE_GROUPS"
    return CalendarOverlapDTO(
        lesson_ids=lesson_ids,
        kind=kind,
        joint_group_ids=joint,
        day=window.day,
        overlap_start_time=window.start_time,
        overlap_end_time=window.end_time,
        weeks=list(window.weeks),
        is_inevitable=None,
        proof_scope=None,
        explanation=_EXPLANATIONS[kind],
    )


def _ordered(overlaps: list[CalendarOverlapDTO]) -> list[CalendarOverlapDTO]:
    return sorted(overlaps, key=lambda o: o.lesson_ids)
