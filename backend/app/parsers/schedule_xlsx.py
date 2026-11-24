"""Розбір розкладу XLSX (data-model.md §6.3.1, епік 4, частина 4.1).

Читається лише контейнер і клітинки: правила шаблону — у `schedule_common.py`. Вміст документа не логується.
"""

import io
import re
from typing import Any

import openpyxl  # type: ignore[import-untyped]  # пакет не постачає типів, а залежність types-openpyxl не додаємо
from defusedxml.ElementTree import fromstring  # type: ignore[import-untyped]

from app.parsers.schedule_common import RawRow, ScheduleParseError, build_schedule, cell_text, recognise_header
from app.parsers.schedule_ooxml_container import PackageRules, check_package, read_small_part, resolve_target

# Розмір книги: шаблон має шість колонок, а реальні розклади — сотні рядків і один-два аркуші. Без цих меж один файл
# малого розміру (клітинка в далекому рядку, щільний чи багатоаркушний файл, діапазон об'єднання на мільйон рядків)
# вичерпує час і пам'ять процесу: `openpyxl` створює об'єкт для кожної клітинки та кожної клітинки діапазону.
# Усе перевіряється до відкриття книги. Рядки й колонки рахуються для клітинок зі значенням: порожня відформатована
# клітинка поза межами не є даними (але входить у загальну кількість клітинок).
MAX_SHEET_ROWS = 10_000
MAX_SHEET_COLUMNS = 30
MAX_BOOK_CELLS = 100_000  # усіх аркушів разом
MAX_SHEETS = 20
MAX_MERGED_CELLS = 100_000
_MERGE_REF_RE = re.compile(r"([A-Z]{1,5})(\d{1,9}):([A-Z]{1,5})(\d{1,9})")
_CELL_REF_RE = re.compile(r"([A-Z]{1,5})(\d{1,9})")
_MAX_REF_CHARS = 40

_WORKBOOK_PART = "xl/workbook.xml"
_WORKBOOK_RELS = "xl/_rels/workbook.xml.rels"
_CONTENT_TYPES = "[Content_Types].xml"
# Типи вмісту, за якими `openpyxl` шукає книгу (XLSX, XLSM, XLTX, XLTM): книга має лежати в стандартному місці.
_WORKBOOK_CONTENT_TYPES = frozenset(
    f"application/vnd.openxmlformats-officedocument.spreadsheetml.{kind}+xml"
    for kind in ("sheet.main", "template.main")
) | frozenset(
    f"application/vnd.ms-excel.{kind}+xml" for kind in ("sheet.macroEnabled.main", "template.macroEnabled.main")
)
_SHARED_STRINGS_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"
_SHEET_RELATIONSHIPS = ("/worksheet", "/chartsheet", "/dialogsheet", "/macrosheet")
_XML_RELATIONSHIPS = ("/styles", "/sharedStrings")


def _column_number(letters: str) -> int:
    number = 0
    for letter in letters:
        number = number * 26 + ord(letter) - ord("A") + 1
    return number


def _local(tag: str) -> str:
    return tag.rpartition("}")[2]


class _BookLimits:
    """Правила книги: які частини XML і які межі аркушів.

    Не залежать від імені частини, кодування й префікса простору імен: аркуші визначає `workbook.xml.rels`, а елементи
    приходять від справжнього XML-парсера.
    """

    def __init__(self) -> None:
        self._sheets: frozenset[str] = frozenset()
        self._in_sheet = False
        self._merged_cells = 0
        self._cells = 0
        self._pending: tuple[int, int] | None = None
        self._has_value = False

    def inspect(self, archive: Any) -> PackageRules:
        xml_parts: set[str] = set()
        large_parts: set[str] = set()
        for override in fromstring(read_small_part(archive, _CONTENT_TYPES)):
            if _local(override.tag) != "Override":
                continue
            part = override.get("PartName", "").lstrip("/")
            content_type = override.get("ContentType", "")
            if content_type in _WORKBOOK_CONTENT_TYPES and part != _WORKBOOK_PART:
                raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")
            if content_type.endswith("+xml"):
                xml_parts.add(part)
            if content_type == _SHARED_STRINGS_TYPE:
                large_parts.add(part)
        sheets: set[str] = set()
        for relationship in fromstring(read_small_part(archive, _WORKBOOK_RELS)):
            kind = relationship.get("Type", "")
            if relationship.get("TargetMode") == "External":
                continue
            target = resolve_target(_WORKBOOK_PART, relationship.get("Target", ""))
            if kind.endswith(_SHEET_RELATIONSHIPS):
                sheets.add(target)
            if kind.endswith(_SHEET_RELATIONSHIPS + _XML_RELATIONSHIPS):
                xml_parts.add(target)
            if kind.endswith("/sharedStrings"):
                large_parts.add(target)
        if len(sheets) > MAX_SHEETS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_SHEETS")
        self._sheets = frozenset(sheets)
        return PackageRules(xml_parts=frozenset(xml_parts), large_parts=frozenset(large_parts | sheets))

    def start_part(self, name: str) -> None:
        self._in_sheet = name in self._sheets
        self._pending = None

    def element(self, name: str, attrib: dict[str, str]) -> None:
        if not self._in_sheet:
            return
        if name == "mergeCell":
            self._merge(attrib.get("ref", ""))
        elif name == "c":
            self._cells += 1
            if self._cells > MAX_BOOK_CELLS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
            self._pending = self._position(attrib.get("r"))
            self._has_value = False
        elif name in ("v", "is"):
            self._has_value = True

    def end(self, name: str) -> None:
        if self._in_sheet and name == "c" and self._pending is not None and self._has_value:
            column, row = self._pending
            if column > MAX_SHEET_COLUMNS or row > MAX_SHEET_ROWS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
        if name == "c":
            self._pending = None

    @staticmethod
    def _position(ref: str | None) -> tuple[int, int] | None:
        """(колонка, рядок) за адресою клітинки `AB12`; адреса без розбору — None."""
        match = _CELL_REF_RE.fullmatch(ref) if ref is not None and len(ref) <= _MAX_REF_CHARS else None
        return (_column_number(match.group(1)), int(match.group(2))) if match else None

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


def _check_container(content: bytes) -> None:
    limits = _BookLimits()
    check_package(
        content,
        _WORKBOOK_PART,
        inspect=limits.inspect,
        on_part=limits.start_part,
        on_element=limits.element,
        on_end=limits.end,
    )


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
            # Дані поза межами вже відхилено до відкриття книги; порожні відформатовані клітинки за межами не читаємо.
            grid = [
                list(values)
                for values in sheet.iter_rows(
                    max_row=min(sheet.max_row, MAX_SHEET_ROWS),
                    max_col=min(sheet.max_column, MAX_SHEET_COLUMNS),
                    values_only=True,
                )
            ]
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
