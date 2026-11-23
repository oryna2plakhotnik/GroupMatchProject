"""Предикат часового перетину двох занять (domain-model.md §5.3; Епік 3 §6.3).

Єдиний предикат накладки: його викликають `calendarOverlaps` (3.3) і пошук та категоризація (3.4, 3.5).
Власних копій правила не пишемо.

Правило: однаковий день, `max(start) < min(end)`, хоча б один спільний тиждень. Суміжні заняття не конфліктують,
час переходу не враховується. Заняття з невідомими день/час/тижні або не розміщені (`UNPLACED`) не
порівнюються: ні наявність, ні відсутність перетину для них не стверджується.
"""

from dataclasses import dataclass

from app.domain.analysis.model import LessonSnapshot


@dataclass(frozen=True)
class Overlap:
    """Вікно перетину двох занять: спільний день, інтервал часу HH:mm і спільні тижні за зростанням."""

    day: int
    start_time: str
    end_time: str
    weeks: tuple[int, ...]


def lessons_overlap(a: LessonSnapshot, b: LessonSnapshot) -> Overlap | None:
    """Вікно перетину двох різних занять або `None`, якщо перетину немає чи він не встановлений."""
    if a.id == b.id:
        return None
    if a.placement != "PLACEABLE" or b.placement != "PLACEABLE":
        return None
    if a.day is None or b.day is None or a.day != b.day:
        return None
    if a.start_time is None or a.end_time is None or b.start_time is None or b.end_time is None:
        return None
    if a.weeks is None or b.weeks is None:
        return None

    # Час у форматі HH:mm із ведучим нулем: лексикографічне порівняння збігається з хронологічним.
    start = max(a.start_time, b.start_time)
    end = min(a.end_time, b.end_time)
    if not start < end:
        return None

    shared_weeks = tuple(sorted(set(a.weeks) & set(b.weeks)))
    if not shared_weeks:
        return None
    return Overlap(day=a.day, start_time=start, end_time=end, weeks=shared_weeks)
