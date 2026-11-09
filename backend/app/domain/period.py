"""Навчальний період сесії (domain-model.md §2, api.md §2 «Кількість тижнів»)."""

from collections.abc import Iterable

SEMESTERS = ("AUTUMN", "SPRING", "SUMMER")

STANDARD_WEEK_COUNT = {"AUTUMN": 14, "SPRING": 15, "SUMMER": 6}

MIN_WEEK_COUNT = 1
MAX_WEEK_COUNT = 30


def standard_week_count(semester: str) -> int:
    return STANDARD_WEEK_COUNT[semester]


def effective_week_count(week_count: int, lesson_weeks: Iterable[Iterable[int] | None]) -> int:
    """max(weekCount, найбільший номер тижня серед занять ефективного набору)."""
    largest = max((week for weeks in lesson_weeks if weeks for week in weeks), default=0)
    return max(week_count, largest)
