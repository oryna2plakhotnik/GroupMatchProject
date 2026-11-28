"""Розклади в імпорті файлів: чисті функції сервісу й визначення формату (Епік 4, 4.1, B2b; api.md §5, епік §6.3).

БД не потрібна. Тести зафіксовано до реалізації `parse_schedule_file`, `error_object`, `allocate_schedule_slots`,
`schedule_filename`, `exceeds_record_limits` у `app/services/files.py` і `detect_schedule_format` у
`app/parsers/schedule_common.py`.
"""
import hashlib
import io
import re
import zipfile
from pathlib import Path

import pytest
from conftest import fixture_bytes
from test_parser_schedule_xlsx import build_xlsx, row
from test_parser_schedule_xlsx_hardening import zip_with_invalid_utf8_name

from app.parsers.schedule_common import MAX_GROUP_RECORDS, MAX_LESSON_RECORDS, detect_schedule_format
from app.services import files

UNSUPPORTED_MESSAGE = "Формат не підтримується. Завантажте розклад у форматі XLSX або DOCX."
OPEN_MESSAGE = "Файл не вдається відкрити."
STRUCTURE_MESSAGE = "Структуру таблиці не розпізнано."
LIMIT_MESSAGE = "Забагато даних у файлі."
PERIOD_MESSAGE = "Семестр розкладу не збігається із семестром сесії."
TOO_LARGE_MESSAGE = "Файл завеликий (понад 10 МБ)."

# (файл, код помилки, формат у FileDTO, повідомлення студенту) — використовується й тестами API.
NEGATIVE_CASES = [
    ("schedule_not_a_template.xlsx", "FILE_PARSE_FAILED", "XLSX", STRUCTURE_MESSAGE),
    ("schedule_corrupted.xlsx", "FILE_PARSE_FAILED", "OTHER", OPEN_MESSAGE),
    ("schedule_xml_entities.xlsx", "FILE_PARSE_FAILED", "XLSX", OPEN_MESSAGE),
    ("schedule_oversized.xlsx", "IMPORT_LIMIT_EXCEEDED", "XLSX", LIMIT_MESSAGE),
    ("schedule_legacy.doc", "UNSUPPORTED_FILE_FORMAT", "OTHER", UNSUPPORTED_MESSAGE),
    ("inp_sample_2025_2026.pdf", "UNSUPPORTED_FILE_FORMAT", "OTHER", UNSUPPORTED_MESSAGE),
    # DOCX розбирається після 4.7 (епік §6.3): `schedule_sample.docx` — успішний випадок, тут лише негативні
    ("schedule_docx_grid.docx", "FILE_PARSE_FAILED", "DOCX", STRUCTURE_MESSAGE),
    ("schedule_xml_entities.docx", "FILE_PARSE_FAILED", "DOCX", OPEN_MESSAGE),
    ("schedule_oversized.docx", "IMPORT_LIMIT_EXCEEDED", "DOCX", LIMIT_MESSAGE),
    ("schedule_corrupted.docx", "FILE_PARSE_FAILED", "OTHER", OPEN_MESSAGE),
]


def uploaded(content: bytes) -> files.UploadedFile:
    return files.UploadedFile(
        content=content, size=len(content), content_hash=hashlib.sha256(content).hexdigest(), head=content[:64]
    )


def parse(content: bytes, session_semester: str = "SPRING") -> files.ParsedFile:
    return files.parse_schedule_file(uploaded(content), session_semester)


# ---------------------------------------------------------------------------------------------------------------
# Формат за вмістом
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fixture", "expected"),
    [
        ("schedule_sample.xlsx", "XLSX"),
        ("schedule_not_a_template.xlsx", "XLSX"),
        ("schedule_xml_entities.xlsx", "XLSX"),
        ("schedule_oversized.xlsx", "XLSX"),
        ("schedule_sample.docx", "DOCX"),
        ("schedule_docx_grid.docx", "DOCX"),
        ("schedule_corrupted.xlsx", "OTHER"),
        ("schedule_corrupted.docx", "OTHER"),
        ("schedule_legacy.doc", "OTHER"),
        ("inp_sample_2025_2026.pdf", "OTHER"),
    ],
)
def test_format_is_detected_by_content(fixture, expected):
    assert detect_schedule_format(fixture_bytes(fixture)) == expected


@pytest.mark.parametrize("content", [b"", "Просто текст".encode(), b"PK\x03\x04 not a zip", b"%PDF-1.4"])
def test_other_bytes_are_other_format(content):
    assert detect_schedule_format(content) == "OTHER"


def test_container_with_invalid_utf8_name_is_other_format_and_a_file_error():
    """`zipfile` кидає UnicodeDecodeError для такого імені: це помилка файлу, а не збій усього запиту."""
    broken = zip_with_invalid_utf8_name(build_xlsx([row()]))
    assert detect_schedule_format(broken) == "OTHER"
    parsed = parse(broken)
    assert (parsed.status, parsed.format, parsed.payload) == ("FAILED", "OTHER", None)
    assert parsed.error == {"code": "FILE_PARSE_FAILED", "message": OPEN_MESSAGE, "details": []}


def test_unexpected_parser_exception_is_a_file_error(monkeypatch):
    """Страхівка: будь-який виняток парсера, окрім ScheduleParseError, не виходить за межі файлу пакета."""

    def boom(content):
        raise ValueError("несподіваний збій")

    monkeypatch.setattr(files, "parse_schedule_xlsx", boom)
    parsed = parse(fixture_bytes("schedule_sample.xlsx"))
    assert (parsed.status, parsed.payload) == ("FAILED", None)
    assert parsed.error == {"code": "FILE_PARSE_FAILED", "message": OPEN_MESSAGE, "details": []}


def test_zip_without_workbook_or_document_is_other_format():
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("readme.txt", "x")
    assert detect_schedule_format(out.getvalue()) == "OTHER"


# ---------------------------------------------------------------------------------------------------------------
# Розбір файлу розкладу
# ---------------------------------------------------------------------------------------------------------------


def test_sample_schedule_is_processed():
    content = fixture_bytes("schedule_sample.xlsx")
    parsed = parse(content)
    assert (parsed.format, parsed.status, parsed.error, parsed.warnings) == ("XLSX", "PROCESSED", None, [])
    assert parsed.content_hash == hashlib.sha256(content).hexdigest()
    assert parsed.payload is not None
    counts = (len(parsed.payload["courses"]), len(parsed.payload["groups"]), len(parsed.payload["lessons"]))
    assert counts == (7, 11, 21)


@pytest.mark.parametrize(("fixture", "code", "file_format", "message"), NEGATIVE_CASES)
def test_failed_schedule_has_error_and_no_payload(fixture, code, file_format, message):
    parsed = parse(fixture_bytes(fixture))
    assert (parsed.status, parsed.format, parsed.payload, parsed.warnings) == ("FAILED", file_format, None, [])
    assert parsed.error == {"code": code, "message": message, "details": []}


def test_oversized_upload_is_failed_without_reading_it():
    big = files.UploadedFile(content=b"", size=files.MAX_FILE_BYTES + 1, content_hash="h" * 64, head=b"PK\x03\x04")
    parsed = files.parse_schedule_file(big, "SPRING")
    assert (parsed.status, parsed.format, parsed.payload) == ("FAILED", "OTHER", None)
    assert parsed.error == {"code": "PAYLOAD_TOO_LARGE", "message": TOO_LARGE_MESSAGE, "details": []}


@pytest.mark.parametrize(
    ("fixture", "session_semester", "mismatch"),
    [
        ("schedule_sample.xlsx", "SPRING", False),
        ("schedule_sample.xlsx", "AUTUMN", True),
        ("schedule_autumn.xlsx", "AUTUMN", False),
        ("schedule_autumn.xlsx", "SPRING", True),
        ("schedule_summer.xlsx", "SUMMER", False),
        ("schedule_summer.xlsx", "SPRING", True),
    ],
)
def test_period_mismatch_is_decided_by_the_service(fixture, session_semester, mismatch):
    parsed = parse(fixture_bytes(fixture), session_semester)
    if mismatch:
        assert (parsed.status, parsed.payload, parsed.warnings) == ("FAILED", None, [])
        assert parsed.error == {"code": "FILE_PERIOD_MISMATCH", "message": PERIOD_MESSAGE, "details": []}
    else:
        assert (parsed.status, parsed.error) == ("PROCESSED", None)


def test_unknown_semester_is_a_warning_not_a_mismatch():
    parsed = parse(build_xlsx([row()], semester_line=None))
    assert parsed.status == "PROCESSED_WITH_WARNINGS" and parsed.error is None
    assert [w["code"] for w in parsed.warnings] == ["PERIOD_UNCONFIRMED"]
    assert parsed.payload is not None and parsed.payload["periodEvidence"]["semester"] is None


def test_unresolved_record_gives_processed_with_warnings():
    parsed = parse(fixture_bytes("schedule_lab.xlsx"))
    assert parsed.status == "PROCESSED_WITH_WARNINGS"
    assert [w["code"] for w in parsed.warnings] == ["UNSUPPORTED_LESSON_MODEL"]
    assert parsed.payload is not None and len(parsed.payload["unresolvedRecords"]) == 1


def test_missing_field_warning_gives_processed_with_warnings():
    parsed = parse(fixture_bytes("schedule_unrecognized_weeks.xlsx"))
    assert parsed.status == "PROCESSED_WITH_WARNINGS"
    assert [w["code"] for w in parsed.warnings] == ["MISSING_FIELD", "MISSING_FIELD"]


# ---------------------------------------------------------------------------------------------------------------
# Повідомлення студенту
# ---------------------------------------------------------------------------------------------------------------


def parser_reasons() -> list[tuple[str, str]]:
    """Пари (код, reason) із вихідного коду парсерів розкладів: нова причина без повідомлення має ламати тест."""
    pattern = re.compile(r'ScheduleParseError\(\s*"([A-Z_]+)",\s*reason="([A-Z_]+)"')
    parsers = Path(__file__).resolve().parents[1] / "app" / "parsers"
    return sorted({pair for path in parsers.glob("schedule_*.py") for pair in pattern.findall(path.read_text("utf-8"))})


def test_parser_reasons_are_found_in_source():
    assert len(parser_reasons()) >= 10


@pytest.mark.parametrize(("code", "reason"), parser_reasons())
def test_every_parser_reason_has_a_student_message(code, reason):
    error = files.error_object(code, reason, "SCHEDULE")
    assert error["code"] == code and error["details"] == []
    assert error["message"] and error["message"] in {OPEN_MESSAGE, STRUCTURE_MESSAGE, LIMIT_MESSAGE}


def test_inp_messages_are_not_changed():
    assert files.error_object("UNSUPPORTED_FILE_FORMAT", None, "INP")["message"] == (
        "Формат не підтримується. Завантажте ІНП у форматі PDF."
    )
    assert files.error_object("FILE_PARSE_FAILED", "FILE_OPEN_FAILED", "INP")["message"] == OPEN_MESSAGE


# ---------------------------------------------------------------------------------------------------------------
# Слоти й імена
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("used", "count", "expected"),
    [
        (set(), 1, [1]),
        (set(), 3, [1, 2, 3]),
        ({1, 3}, 2, [2, 4]),
        ({1, 2, 3}, 1, [4]),
        (set(range(1, 20)), 1, [20]),
        (set(range(1, 21)), 1, None),
        (set(range(1, 20)), 2, None),
        ({2}, 0, []),
    ],
)
def test_schedule_slots_take_the_smallest_free_numbers(used, count, expected):
    assert files.allocate_schedule_slots(used, count) == expected


@pytest.mark.parametrize(
    ("slot", "file_format", "name"),
    [
        (1, "XLSX", "Розклад 1.xlsx"),
        (2, "DOCX", "Розклад 2.docx"),
        (3, "OTHER", "Розклад 3"),
        (20, "XLSX", "Розклад 20.xlsx"),
    ],
)
def test_schedule_filename_is_neutral(slot, file_format, name):
    assert files.schedule_filename(slot, file_format) == name


# ---------------------------------------------------------------------------------------------------------------
# Сумарні ліміти записів (overview.md §8)
# ---------------------------------------------------------------------------------------------------------------


def payload_with(groups: int, lessons: int) -> dict:
    return {"groups": [{}] * groups, "lessons": [{}] * lessons}


def test_record_limits_are_the_overview_values():
    assert (MAX_GROUP_RECORDS, MAX_LESSON_RECORDS) == (5000, 20000)


@pytest.mark.parametrize(
    ("active", "new", "exceeds"),
    [
        ([], payload_with(0, 0), False),
        ([], payload_with(5000, 20000), False),
        ([payload_with(3000, 10000)], payload_with(2000, 10000), False),
        ([payload_with(3000, 10)], payload_with(2001, 10), True),
        ([payload_with(10, 12000)], payload_with(10, 8001), True),
        ([payload_with(3000, 10), payload_with(1000, 10)], payload_with(1001, 10), True),
    ],
)
def test_total_records_of_all_schedules_are_limited(active, new, exceeds):
    assert files.exceeds_record_limits(active, new) is exceeds
