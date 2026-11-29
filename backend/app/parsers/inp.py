"""Розбір ІНП — текстового PDF з експорту САЗ (data-model.md §6.2, епік §5.2).

Читаються лише таблиці: текст поза ними (шапка, ПІБ, номер заліковки, дата, підписи) не читається.
Вміст документа не логується.
"""

import io
import logging
import re
import uuid
from typing import Any

import pdfplumber

# Шум pdfminer про шрифти документа не потрібен у журналах.
logging.getLogger("pdfminer").setLevel(logging.ERROR)

MAX_RECORDS = 100

SEMESTER_HEADERS = {"осінь": "AUTUMN", "весна": "SPRING", "дпвс": "SUMMER"}
SECTION_TYPES = {
    "1.1": "MANDATORY",
    "1.2": "MANDATORY",
    "2.1": "ELECTIVE_PROFESSIONAL",
    "2.2": "ELECTIVE_FREE_CHOICE",
    "3.1": "MANDATORY",  # атестація — нормативна складова (data-model.md §6.2)
}

_SECTION_RE = re.compile(r"^\s*(\d+\.\d+)\.?\s")
_ROW_NUMBER_RE = re.compile(r"^\s*\d+\s*$")
_HOURS_CREDITS_RE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)\s*/\s*(\d+(?:[.,]\d+)?)\s*$")


class InpParseError(Exception):
    """Файл не вдалося розібрати як ІНП.

    `code` — код ErrorObject (api.md §11); `reason` уточнює причину для повідомлення студенту,
    коли один код описує різні ситуації (епік §5.2: файл не відкривається / структуру не розпізнано).
    """

    def __init__(self, code: str, reason: str | None = None):
        super().__init__(code)
        self.code = code
        self.reason = reason


def is_pdf(content: bytes) -> bool:
    """Тип файлу визначається за сигнатурою, а не за розширенням чи MIME."""
    return content.lstrip()[:5] == b"%PDF-"


def _clean(cell: Any) -> str:
    return " ".join(str(cell).split()) if cell is not None else ""


def _is_filled(cell: Any) -> bool:
    """Комірка семестру заповнена, якщо це «години/кредити» з ненульовим значенням: `0/0` — дисципліни в цьому
    семестрі немає (data-model.md §6.2)."""
    match = _HOURS_CREDITS_RE.match(_clean(cell))
    return match is not None and any(float(part.replace(",", ".")) > 0 for part in match.groups())


def _semester_columns(row: list[Any]) -> dict[int, str]:
    columns = {}
    for index, cell in enumerate(row):
        semester = SEMESTER_HEADERS.get(_clean(cell).lower())
        if semester:
            columns[index] = semester
    return columns


def parse_inp(content: bytes) -> dict[str, Any]:
    """Повертає INPPayload (schemaVersion 1) або кидає InpParseError."""
    if not is_pdf(content):
        raise InpParseError("UNSUPPORTED_FILE_FORMAT")

    try:
        with pdfplumber.open(io.BytesIO(content)) as pdf:
            pages = [(page.page_number, len(page.chars), page.extract_tables()) for page in pdf.pages]
    except Exception as exc:  # pdfminer кидає різні винятки для пошкоджених файлів
        raise InpParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc

    if not pages or all(char_count == 0 for _, char_count, _ in pages):
        raise InpParseError("PDF_TEXT_LAYER_MISSING")

    disciplines: list[dict[str, Any]] = []
    semester_columns: dict[int, str] = {}
    current_type: str | None = None

    for page_number, _, tables in pages:
        for table in tables:
            for row_index, row in enumerate(table, start=1):
                header_columns = _semester_columns(row)
                if header_columns:
                    semester_columns = header_columns
                    continue

                first = _clean(row[0]) if row else ""
                section = _SECTION_RE.match(first)
                if section:
                    current_type = SECTION_TYPES.get(section.group(1))
                    continue

                name = _clean(row[1]) if len(row) > 1 else ""
                if not _ROW_NUMBER_RE.match(first) or not name or not semester_columns:
                    continue

                location = f"сторінка {page_number}, рядок таблиці {row_index}"
                # None — дисципліна без розпізнаного семестра (перевіряється далі).
                semesters: list[str | None] = [
                    semester
                    for index, semester in semester_columns.items()
                    if index < len(row) and _is_filled(row[index])
                ]
                for semester in semesters or [None]:
                    disciplines.append(
                        {
                            "id": str(uuid.uuid4()),
                            "name": name,
                            "semester": semester,
                            "type": current_type,
                            "sourceLocation": location,
                        }
                    )

    if not semester_columns or not disciplines:
        raise InpParseError("FILE_PARSE_FAILED")
    if len(disciplines) > MAX_RECORDS:
        raise InpParseError("IMPORT_LIMIT_EXCEEDED")

    return {"schemaVersion": 1, "academicYearStart": None, "disciplines": disciplines}
