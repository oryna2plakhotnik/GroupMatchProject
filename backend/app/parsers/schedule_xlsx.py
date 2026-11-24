"""Розбір розкладу XLSX (data-model.md §6.3.1, епік 4, частина 4.1).

Читається лише контейнер і клітинки: правила шаблону — у `schedule_common.py`. Вміст документа не логується.
"""

import io
import re
from typing import Any

import openpyxl  # type: ignore[import-untyped]  # пакет не постачає типів, а залежність types-openpyxl не додаємо

from app.parsers.schedule_ooxml_container import check_package
from app.parsers.schedule_common import RawRow, ScheduleParseError, build_schedule, cell_text, recognise_header

# Розмір аркуша: шаблон має шість колонок, а реальні розклади — сотні рядків. Без цих меж один файл малого розміру
# (клітинка в далекому рядку, щільний аркуш, діапазон об'єднання на мільйон рядків) вичерпує час і пам'ять процесу:
# `openpyxl` створює об'єкт для кожної клітинки. Перевіряється до відкриття книги.
MAX_SHEET_ROWS = 10_000
MAX_SHEET_COLUMNS = 30
MAX_SHEET_CELLS = 100_000
MAX_MERGED_CELLS = 100_000
_MERGE_REF_RE = re.compile(r"([A-Z]{1,5})(\d{1,9}):([A-Z]{1,5})(\d{1,9})")
_CELL_REF_RE = re.compile(r"([A-Z]{1,5})(\d{1,9})")
_MAX_REF_CHARS = 40


def _column_number(letters: str) -> int:
    number = 0
    for letter in letters:
        number = number * 26 + ord(letter) - ord("A") + 1
    return number


class _SheetLimits:
    """Правила аркуша для кожного елемента XML усіх частин файлу: не залежать від імені, кодування й префікса."""

    def __init__(self) -> None:
        self._merged_cells = 0
        self._cells = 0

    def start_part(self, _name: str) -> None:
        self._cells = 0

    def element(self, name: str, attrib: dict[str, str]) -> None:
        if name == "mergeCell":
            self._merge(attrib.get("ref", ""))
        elif name == "c":
            self._cells += 1
            if self._cells > MAX_SHEET_CELLS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
            self._reference(attrib.get("r"), column=True)
        elif name == "row":
            self._reference(attrib.get("r"), column=False)

    def _merge(self, ref: str) -> None:
        match = _MERGE_REF_RE.fullmatch(ref) if len(ref) <= _MAX_REF_CHARS else None
        if match is None:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="INVALID_MERGE")
        first_col, first_row, last_col, last_row = match.groups()
        columns = abs(_column_number(last_col) - _column_number(first_col)) + 1
        rows = abs(int(last_row) - int(first_row)) + 1
        self._merged_cells += columns * rows
        if self._merged_cells > MAX_MERGED_CELLS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="MERGED_RANGE_TOO_LARGE")

    @staticmethod
    def _reference(ref: str | None, *, column: bool) -> None:
        """Адреса клітинки (`AB12`) або номер рядка (`12`): координати поза межами аркуша відхиляються."""
        if ref is None or len(ref) > _MAX_REF_CHARS:
            return
        if column:
            match = _CELL_REF_RE.fullmatch(ref)
            if match is None:
                return
            letters, number = match.groups()
            if _column_number(letters) > MAX_SHEET_COLUMNS or int(number) > MAX_SHEET_ROWS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
        elif ref.isascii() and ref.isdigit() and int(ref) > MAX_SHEET_ROWS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")


def _check_container(content: bytes) -> None:
    limits = _SheetLimits()
    check_package(content, "xl/workbook.xml", on_part=limits.start_part, on_element=limits.element)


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
