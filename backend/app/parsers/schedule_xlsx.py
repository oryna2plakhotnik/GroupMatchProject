"""Розбір розкладу XLSX (data-model.md §6.3.1, епік 4, частина 4.1).

Читається лише контейнер і клітинки: правила шаблону — у `schedule_common.py`. Вміст документа не логується.
"""

import io
import re
import zipfile
import zlib
from typing import Any

import openpyxl  # type: ignore[import-untyped]  # пакет не постачає типів, а залежність types-openpyxl не додаємо

from app.parsers.schedule_common import RawRow, ScheduleParseError, build_schedule, cell_text, recognise_header

MAX_UNPACKED_BYTES = 50 * 1024 * 1024  # overview.md §8
# Розмір аркуша: до 20 000 записів занять (overview.md §8), шаблон має шість колонок. Без цих меж один файл малого
# розміру з клітинкою в далекому рядку чи діапазоном об'єднання на мільйон рядків вичерпує пам'ять процесу.
MAX_SHEET_ROWS = 20_000
MAX_SHEET_COLUMNS = 100
MAX_MERGED_CELLS = 100_000
_PROLOG_BYTES = 64 * 1024
_CHUNK_BYTES = 64 * 1024
_XML_DECLARATION_RE = re.compile(rb"<!\s*(?:DOCTYPE|ENTITY)", re.IGNORECASE)
_MERGE_TAG_RE = re.compile(rb"<(?:\w+:)?mergeCell\b")
_MERGE_REF_RE = re.compile(rb"<(?:\w+:)?mergeCell\b[^>]*?\bref=[\"']([A-Z]{1,5})(\d{1,9}):([A-Z]{1,5})(\d{1,9})[\"']")

# ValueError охоплює UnicodeDecodeError: `zipfile` кидає його, коли ім'я запису позначено як UTF-8, але не є ним.
_CONTAINER_ERRORS = (zipfile.BadZipFile, zlib.error, OSError, EOFError, RuntimeError, NotImplementedError, ValueError)


def _column_number(letters: bytes) -> int:
    number = 0
    for letter in letters:
        number = number * 26 + letter - ord("A") + 1
    return number


def _merged_cells_area(sheet_xml: bytes) -> int:
    """Загальна кількість клітинок у діапазонах об'єднання аркуша. Перевіряється до openpyxl: він створює об'єкт
    для кожної клітинки діапазону вже під час завантаження книги."""
    refs = _MERGE_REF_RE.findall(sheet_xml)
    if len(refs) != len(_MERGE_TAG_RE.findall(sheet_xml)):
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="INVALID_MERGE")
    area = 0
    for first_col, first_row, last_col, last_row in refs:
        columns = abs(_column_number(last_col) - _column_number(first_col)) + 1
        rows = abs(int(last_row) - int(first_row)) + 1
        area += columns * rows
    return area


def _check_container(content: bytes) -> None:
    """Тип визначається за вмістом, а не за розширенням. Пошкоджене, небезпечне й завелике відхиляється до розбору."""
    if not content.startswith(b"PK"):
        raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except _CONTAINER_ERRORS as exc:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc
    with archive:
        if "xl/workbook.xml" not in archive.namelist():
            raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
        infos = archive.infolist()
        if sum(info.file_size for info in infos) > MAX_UNPACKED_BYTES:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
        total = 0
        merged_cells = 0
        try:
            for info in infos:
                if info.is_dir():
                    continue
                prolog = b""
                is_xml = info.filename.endswith((".xml", ".rels"))
                is_sheet = info.filename.startswith("xl/worksheets/") and info.filename.endswith(".xml")
                sheet_xml = bytearray()
                with archive.open(info) as member:
                    while chunk := member.read(_CHUNK_BYTES):
                        total += len(chunk)  # заявлений розмір у заголовку архіву може не збігатися з реальним
                        if total > MAX_UNPACKED_BYTES:
                            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
                        if is_xml and len(prolog) < _PROLOG_BYTES:
                            prolog += chunk[: _PROLOG_BYTES - len(prolog)]
                        if is_sheet:
                            sheet_xml += chunk
                if _XML_DECLARATION_RE.search(prolog):
                    raise ScheduleParseError("FILE_PARSE_FAILED", reason="XML_ENTITIES")
                if is_sheet:
                    merged_cells += _merged_cells_area(bytes(sheet_xml))
                    if merged_cells > MAX_MERGED_CELLS:
                        raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="MERGED_RANGE_TOO_LARGE")
        except _CONTAINER_ERRORS as exc:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc


def _find_header(grid: list[list[Any]]) -> tuple[int, dict[str, int]] | None:
    """Перший рядок аркуша (з 1), у якому розпізнано заголовки шаблону, і індекси колонок."""
    for number, values in enumerate(grid, start=1):
        columns = recognise_header([cell_text(value) for value in values])
        if columns:
            return number, columns
    return None


def _apply_merges(sheet: Any, grid: list[list[Any]], header_row: int) -> None:
    """Об'єднання по вертикалі поширює значення верхньої клітинки на всі рядки діапазону під заголовком.

    Горизонтальні об'єднання під заголовком не підтримуються, над заголовком (шапка) не враховуються.
    """
    for merged in sheet.merged_cells.ranges:
        if merged.max_row <= header_row:
            continue
        if merged.min_col != merged.max_col:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="HORIZONTAL_MERGE")
        if merged.min_row > len(grid):
            continue
        column = merged.min_col - 1
        top_row = grid[merged.min_row - 1]
        top = top_row[column] if column < len(top_row) else None
        for number in range(max(merged.min_row + 1, header_row + 1), min(merged.max_row, len(grid)) + 1):
            row = grid[number - 1]
            if column < len(row):
                row[column] = top


def _raw_text(values: list[Any], index: int | None) -> str | None:
    if index is None or index >= len(values):
        return None
    return cell_text(values[index])


def parse_schedule_xlsx(content: bytes) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Повертає (SchedulePayload, попередження) або кидає ScheduleParseError."""
    _check_container(content)
    try:
        workbook = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    except Exception as exc:  # openpyxl кидає різні винятки для пошкоджених книг
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc

    try:
        for sheet_number, sheet in enumerate(workbook.worksheets, start=1):
            if sheet.max_row > MAX_SHEET_ROWS or sheet.max_column > MAX_SHEET_COLUMNS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
            grid = [list(values) for values in sheet.iter_rows(values_only=True)]
            found = _find_header(grid)
            if found is None:
                continue
            header_row, columns = found
            _apply_merges(sheet, grid, header_row)
            period_lines = [text for values in grid[: header_row - 1] for value in values if (text := cell_text(value))]
            rows = [
                RawRow(
                    location=f"Аркуш {sheet_number}, рядок {number}",
                    day=_raw_text(values, columns.get("day")),
                    time=_raw_text(values, columns.get("time")),
                    course=_raw_text(values, columns.get("course")),
                    group=_raw_text(values, columns.get("group")),
                    weeks=_raw_text(values, columns.get("weeks")),
                    room=_raw_text(values, columns.get("room")),
                )
                for number, values in enumerate(grid[header_row:], start=header_row + 1)
            ]
            return build_schedule(rows, period_lines, has_day="day" in columns, has_weeks="weeks" in columns)
    finally:
        workbook.close()
    raise ScheduleParseError("FILE_PARSE_FAILED", reason="TEMPLATE_NOT_RECOGNISED")
