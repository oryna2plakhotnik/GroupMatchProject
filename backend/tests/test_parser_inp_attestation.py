"""Парсер ІНП: блок «Атестація» (розділ 3.1) і комірки `0/0` (Епік 2, #127; data-model.md §6.2). БД не потрібна.

Правила (рішення 29.11): атестація — нормативна складова (`MANDATORY`, як практика в 1.2); кредити в контракт
не входять. Семестр дає лише заповнена комірка «години/кредити»: комірка `0/0` (нуль годин і нуль кредитів) означає,
що в цьому семестрі дисципліни немає, а не заповнений семестр. Атестація із ненульовими значеннями в кількох
семестрах дає запис на кожен із них.

Фікстура `inp_with_attestation.pdf` — знеособлена, у стилі еталона: розділи 2.1, 2.2, `3. Атестація`, `3.1`.
Після фіксації не змінюється (docs/epics/README.md §6).
"""

from collections import Counter

import pytest
from conftest import fixture_bytes

from app.parsers.inp import parse_inp

EXPECTED = Counter(
    {
        ("Тестова дисципліна А", "AUTUMN", "ELECTIVE_PROFESSIONAL"): 1,
        ("Тестова дисципліна Б (двосеместрова)", "AUTUMN", "ELECTIVE_PROFESSIONAL"): 1,
        ("Тестова дисципліна Б (двосеместрова)", "SPRING", "ELECTIVE_PROFESSIONAL"): 1,
        ("Тестова дисципліна В (нульова осінь)", "SPRING", "ELECTIVE_PROFESSIONAL"): 1,
        ("Тестова вільна дисципліна", "AUTUMN", "ELECTIVE_FREE_CHOICE"): 1,
        ("Кваліфікаційна робота", "SUMMER", "MANDATORY"): 1,
        ("Тестовий атестаційний екзамен", "SPRING", "MANDATORY"): 1,
        ("Тестовий атестаційний екзамен", "SUMMER", "MANDATORY"): 1,
    }
)


@pytest.fixture(scope="module")
def payload() -> dict:
    return parse_inp(fixture_bytes("inp_with_attestation.pdf"))


def records(payload: dict, name: str) -> list[dict]:
    return [d for d in payload["disciplines"] if d["name"] == name]


def test_all_records_match_expected_ignoring_order_and_id(payload):
    actual = Counter((d["name"], d["semester"], d["type"]) for d in payload["disciplines"])
    assert actual == EXPECTED
    assert len(payload["disciplines"]) == 8


def test_attestation_with_credits_in_one_semester_gives_one_mandatory_record(payload):
    """`Кваліфікаційна робота`: 0/0, 0/0, 0/14 → лише ДПВС (SUMMER), тип нормативний."""
    [record] = records(payload, "Кваліфікаційна робота")
    assert record["semester"] == "SUMMER"
    assert record["type"] == "MANDATORY"


def test_attestation_with_values_in_two_semesters_gives_a_record_for_each(payload):
    """`Тестовий атестаційний екзамен`: 0/0, 1/2, 0/3 → SPRING і SUMMER; осінь із 0/0 запису не дає."""
    found = records(payload, "Тестовий атестаційний екзамен")
    assert sorted(d["semester"] for d in found) == ["SPRING", "SUMMER"]
    assert {d["type"] for d in found} == {"MANDATORY"}
    assert len({d["id"] for d in found}) == 2


def test_zero_cell_in_a_regular_row_is_not_a_semester(payload):
    """`0/0` в осінній колонці звичайної дисципліни: запис лише на весну, а не два."""
    [record] = records(payload, "Тестова дисципліна В (нульова осінь)")
    assert record["semester"] == "SPRING"


def test_regular_sections_keep_their_types_and_semesters(payload):
    by_name = {(d["name"], d["semester"]): d["type"] for d in payload["disciplines"]}
    assert by_name[("Тестова дисципліна А", "AUTUMN")] == "ELECTIVE_PROFESSIONAL"
    assert by_name[("Тестова вільна дисципліна", "AUTUMN")] == "ELECTIVE_FREE_CHOICE"
    two_semesters = records(payload, "Тестова дисципліна Б (двосеместрова)")
    assert sorted(d["semester"] for d in two_semesters) == ["AUTUMN", "SPRING"]


def test_totals_and_section_rows_are_not_disciplines(payload):
    names = {d["name"] for d in payload["disciplines"]}
    assert not any(n.startswith(("Разом", "Всього", "3.", "2.")) for n in names)
    assert "Атестація" not in names


def test_credits_are_not_part_of_the_contract(payload):
    for record in payload["disciplines"]:
        assert set(record) == {"id", "name", "semester", "type", "sourceLocation"}


def test_no_unknown_type_or_unconfirmed_semester_records(payload):
    """Нічого з цього документа не лишається без типу чи без семестру (хибних питань студенту немає)."""
    assert all(d["type"] is not None for d in payload["disciplines"])
    assert all(d["semester"] is not None for d in payload["disciplines"])


def test_personal_data_is_not_extracted(payload):
    text = str(payload)
    assert "[ПІБ СТУДЕНТА]" not in text and "[ДАТА]" not in text
