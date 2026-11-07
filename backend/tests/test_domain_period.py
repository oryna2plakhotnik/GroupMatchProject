"""Навчальний період у domain/ (епік §5.1, §9 «Domain»; api.md §2 «Кількість тижнів»). БД не потрібна."""
import pytest

from app.domain.period import effective_week_count, standard_week_count


@pytest.mark.parametrize(("semester", "weeks"), [("AUTUMN", 14), ("SPRING", 15), ("SUMMER", 6)])
def test_standard_week_count(semester, weeks):
    assert standard_week_count(semester) == weeks


def test_effective_week_count_extends_to_max_lesson_week():
    assert effective_week_count(12, [[1, 2, 3], [5, 14]]) == 14


def test_effective_week_count_keeps_week_count_when_lessons_are_shorter():
    assert effective_week_count(12, [[1, 10], [2, 4]]) == 12


def test_effective_week_count_without_lessons():
    assert effective_week_count(12, []) == 12
