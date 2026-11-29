"""Парсер ІНП: рядок із `0/0` в усіх семестрах (Епік 2, #127; побажання Т1 до PR #185). БД не потрібна.

Комірка `0/0` — не заповнений семестр, тож рядок без жодного ненульового семестру лишається із чинним правилом
data-model.md §6.2: один запис із `semester = null` (студент уточнює семестр). Фікстура `inp_zero_row.pdf` —
знеособлена. Після фіксації не змінюється (docs/epics/README.md §6).
"""

from collections import Counter

from conftest import fixture_bytes

from app.parsers.inp import parse_inp


def test_row_with_zero_cells_only_gives_one_record_without_semester():
    payload = parse_inp(fixture_bytes("inp_zero_row.pdf"))
    actual = Counter((d["name"], d["semester"], d["type"]) for d in payload["disciplines"])
    assert actual == Counter(
        {
            ("Тестова дисципліна А", "AUTUMN", "ELECTIVE_PROFESSIONAL"): 1,
            ("Тестова дисципліна без семестру", None, "ELECTIVE_PROFESSIONAL"): 1,
        }
    )
