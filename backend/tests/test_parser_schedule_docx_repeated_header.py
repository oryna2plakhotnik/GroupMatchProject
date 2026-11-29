"""Повторений рядок заголовків у таблиці DOCX (Епік 4, §14 п. 13; рішення координаторки 28.11 замість Т1).

Word повторює рядок заголовків на кожній сторінці. Такий рядок не є заняттям: парсер DOCX пропускає рядок, що
збігається із заголовком, без попередження. Зафіксований `test_parser_schedule_docx.py` не змінюється; тести
додано окремим файлом. БД не потрібна.
"""

import pytest
from app.parsers.schedule_docx import parse_schedule_docx
from conftest import fixture_bytes
from test_parser_schedule_docx import COURSE, HEADER, build_docx, row


def _course_names(payload) -> list[str]:
    return sorted(c["name"] for c in payload["courses"])


def test_repeated_header_row_is_skipped_without_warning():
    payload, warnings = parse_schedule_docx(
        build_docx([row(), tuple(HEADER), row(day="Вівторок")])  # заголовок повторено між рядками даних
    )
    assert len(payload["lessons"]) == 2
    assert _course_names(payload) == [COURSE.split(",")[0]], "повторений заголовок не стає курсом"
    assert payload["unresolvedRecords"] == []
    assert warnings == []


def test_repeated_header_row_gives_the_same_result_as_no_repetition():
    plain, plain_warnings = parse_schedule_docx(build_docx([row(), row(day="Вівторок")]))
    repeated, repeated_warnings = parse_schedule_docx(build_docx([row(), tuple(HEADER), row(day="Вівторок")]))
    assert _course_names(plain) == _course_names(repeated)
    assert sorted((le["day"], le["startTime"], le["endTime"]) for le in plain["lessons"]) == sorted(
        (le["day"], le["startTime"], le["endTime"]) for le in repeated["lessons"]
    )
    assert plain_warnings == repeated_warnings == []


def test_header_repeated_with_different_spacing_and_case_is_skipped():
    variant = ("  день ", "ЧАС", "Дисципліна,  викладач", "група", "Тижні ", "аудиторія")
    payload, warnings = parse_schedule_docx(build_docx([row(), variant, row(day="Вівторок")]))
    assert len(payload["lessons"]) == 2
    assert warnings == []


def test_row_that_only_partly_matches_the_header_is_not_skipped():
    """Рядок із назвою курсу «Група» в колонці курсу — це дані, а не повторений заголовок."""
    lookalike = ("Середа", "10.00-11.20", "Група", "1", "2-11", "1-101")
    payload, _ = parse_schedule_docx(build_docx([row(), lookalike]))
    assert "Група" in _course_names(payload)
    assert len(payload["lessons"]) == 2


@pytest.mark.parametrize("position", ["first", "last"])
def test_repeated_header_as_first_or_last_row_is_skipped(position):
    rows = [tuple(HEADER), row()] if position == "first" else [row(), tuple(HEADER)]
    payload, warnings = parse_schedule_docx(build_docx(rows))
    assert len(payload["lessons"]) == 1
    assert warnings == []


def test_sample_without_repetition_is_unchanged():
    payload, warnings = parse_schedule_docx(fixture_bytes("schedule_sample.docx"))
    assert payload["unresolvedRecords"] == [] and warnings == []
