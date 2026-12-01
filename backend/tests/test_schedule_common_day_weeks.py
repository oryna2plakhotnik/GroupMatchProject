"""Покращення parse_day і parse_weeks у спільному ядрі (#182). Усі приклади штучні."""

import pytest

from app.parsers.schedule_common import parse_day, parse_weeks


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("П `ятниця", 5),
        ("П ' ятниця", 5),
        ("П’ятниця", 5),
        ("П'ятниця", 5),
        ("Середа", 3),  # кирилична С — як і раніше
        ("Cереда", 3),  # перша літера латинська C
        ("Cубота", 6),
        ("Середа", 3),
        ("Понеділок", 1),
    ],
)
def test_parse_day_normalisations(text: str, expected: int) -> None:
    assert parse_day(text) == expected


@pytest.mark.parametrize("text", ["", "   ", "Dереда", "Xубота", "Пя тниця", "ereda", "Ceда"])
def test_parse_day_does_not_guess(text: str) -> None:
    assert parse_day(text) is None


def test_parse_day_latin_inside_prefix_is_not_normalised() -> None:
    # латинська літера не на початку слова: префікс «сер» не збігається
    assert parse_day("Сeреда") is None
    assert parse_day("Cеpеда") is None


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("2,4,6,8,\n10", [2, 4, 6, 8, 10]),
        ("1-9,\n11,13", [*range(1, 10), 11, 13]),
        ("2, 4, 6, \n8-10", [2, 4, 6, 8, 9, 10]),
        ("2,4,\r\n6", [2, 4, 6]),
        ("2,4\n6", [2, 4, 6]),
    ],
)
def test_parse_weeks_trailing_comma_before_line_break(text: str, expected: list[int]) -> None:
    assert parse_weeks(text) == expected


@pytest.mark.parametrize("text", ["2,,4", ",2", "2,4,", "2,4,\n", "2,\n,4", "2,,\n4", ",", "1-3,,5", "2, ,4"])
def test_parse_weeks_does_not_guess(text: str) -> None:
    assert parse_weeks(text) is None
