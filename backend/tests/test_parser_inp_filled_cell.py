"""Парсер ІНП: що вважається заповненою коміркою семестру (Епік 2, #127; рев'ю PR #185). БД не потрібна.

Комірка заповнена, якщо це «години/кредити» з ненульовим значенням хоча б одного числа; роздільник дробової частини —
крапка або кома. `0/0`, порожня чи некоректна комірка заповненою не є (data-model.md §6.2).
Після фіксації не змінюється (docs/epics/README.md §6).
"""

import pytest

from app.parsers.inp import _is_filled


@pytest.mark.parametrize(
    ("cell", "expected"),
    [
        ("0/14", True),
        ("14/0", True),
        ("3/4", True),
        ("3/3.5", True),
        ("2,5/0", True),
        ("0/0,5", True),
        (" 0 / 14 ", True),
        ("0/0", False),
        ("0.0/0.0", False),
        ("0,0/0,0", False),
        ("00/000", False),
        ("", False),
        (None, False),
        ("-1/2", False),
        ("3", False),
        ("абв", False),
    ],
)
def test_is_filled(cell, expected):
    assert _is_filled(cell) is expected
