"""Предикат часового перетину двох занять (domain-model.md §5.3; Епік 3 §6.3).

Єдиний предикат накладки: його викликають `calendarOverlaps` (3.3) і пошук та категоризація (3.4, 3.5).
Власних копій правила не пишемо.

Правило: однаковий день, `max(start) < min(end)`, хоча б один спільний тиждень. Суміжні заняття не конфліктують,
час переходу не враховується. Заняття з невідомими день/час/тижні або не розміщені (`UNPLACED`) не
порівнюються: ні наявність, ні відсутність перетину для них не стверджується.

Час порівнюється за хвилинами від півночі, тож «9:00» і «09:00» рівнозначні; у вікні перетину час повертається
як `HH:mm`. Заняття з `end <= start` (нульова чи від'ємна тривалість) перетину не дають. Дублікати в `weeks`
згортаються; допустимий діапазон тижнів предикат не перевіряє — це відповідальність побудови знімка.
Рядок часу, що не є `H:mm`/`HH:mm`, спричиняє `ValueError`: некоректні дані не мовчать.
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

    start = max(minutes_of_day(a.start_time), minutes_of_day(b.start_time))
    end = min(minutes_of_day(a.end_time), minutes_of_day(b.end_time))
    if not start < end:
        return None

    shared_weeks = tuple(sorted(set(a.weeks) & set(b.weeks)))
    if not shared_weeks:
        return None
    return Overlap(day=a.day, start_time=_format(start), end_time=_format(end), weeks=shared_weeks)


def minutes_of_day(value: str) -> int:
    """Хвилини від півночі для `H:mm` / `HH:mm` (лише ASCII-цифри); інакше `ValueError`. Розбір часу для аналізу."""
    hours, separator, minutes = value.partition(":")
    if (
        not separator
        or not (hours.isascii() and hours.isdigit())
        or not (minutes.isascii() and minutes.isdigit())
        or len(minutes) != 2
    ):
        raise ValueError(f"Некоректний час заняття: {value!r}; очікується HH:mm")
    return int(hours) * 60 + int(minutes)


def _format(total_minutes: int) -> str:
    return f"{total_minutes // 60:02d}:{total_minutes % 60:02d}"
