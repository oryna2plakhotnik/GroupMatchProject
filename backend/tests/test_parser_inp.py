"""Парсер ІНП (епік §5.2, §9 «Парсер»; data-model.md §6.2). БД не потрібна."""
import json
import uuid
from collections import Counter

import pytest
from conftest import FIXTURES, fixture_bytes

from app.parsers.inp import InpParseError, parse_inp

EXPECTED = json.loads((FIXTURES / "inp_sample_2025_2026.expected.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def payload() -> dict:
    return parse_inp(fixture_bytes("inp_sample_2025_2026.pdf"))


def test_payload_header(payload):
    assert payload["schemaVersion"] == 1
    assert payload["academicYearStart"] is None


def test_records_match_expected_ignoring_order_and_id(payload):
    actual = Counter((d["name"], d["semester"], d["type"]) for d in payload["disciplines"])
    expected = Counter((d["name"], d["semester"], d["type"]) for d in EXPECTED["disciplines"])
    assert actual == expected
    assert len(payload["disciplines"]) == EXPECTED["counts"]["total"] == 16


def test_semester_counts(payload):
    counts = Counter(d["semester"] for d in payload["disciplines"])
    assert counts == {"AUTUMN": 7, "SPRING": 7, "SUMMER": 2}


def test_record_shape(payload):
    ids = [d["id"] for d in payload["disciplines"]]
    assert len(set(ids)) == len(ids)
    for d in payload["disciplines"]:
        assert set(d) == {"id", "name", "semester", "type", "sourceLocation"}
        assert uuid.UUID(d["id"]).version == 4
        assert isinstance(d["sourceLocation"], str) and d["sourceLocation"]


def test_multiline_names_are_joined_with_single_space(payload):
    for d in payload["disciplines"]:
        assert "\n" not in d["name"]
        assert "  " not in d["name"]
        assert d["name"] == d["name"].strip()


def test_row_with_two_semesters_gives_two_records(payload):
    name = "Методи оптимізації та дослідження операцій"
    records = [d for d in payload["disciplines"] if d["name"] == name]
    assert sorted(d["semester"] for d in records) == ["AUTUMN", "SPRING"]
    assert records[0]["id"] != records[1]["id"]


def test_personal_data_is_not_extracted(payload):
    dumped = json.dumps(payload, ensure_ascii=False)
    for marker in ("[ПІБ СТУДЕНТА]", "[ДАТА]", "ПІБ"):
        assert marker not in dumped


@pytest.mark.parametrize(
    ("fixture", "code"),
    [
        ("inp_no_text_layer.pdf", "PDF_TEXT_LAYER_MISSING"),
        ("not_an_inp.pdf", "FILE_PARSE_FAILED"),
        ("corrupted.pdf", "FILE_PARSE_FAILED"),
    ],
)
def test_negative_fixtures(fixture, code):
    with pytest.raises(InpParseError) as exc:
        parse_inp(fixture_bytes(fixture))
    assert exc.value.code == code


@pytest.mark.parametrize("content", [b"PK\x03\x04 not a pdf", "Просто текст".encode(), b""])
def test_not_a_pdf_by_content(content):
    with pytest.raises(InpParseError) as exc:
        parse_inp(content)
    assert exc.value.code == "UNSUPPORTED_FILE_FORMAT"
