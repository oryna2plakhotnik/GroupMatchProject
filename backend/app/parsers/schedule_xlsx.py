"""Розбір розкладу XLSX (data-model.md §6.3.1, епік 4, частина 4.1).

Читається лише контейнер і клітинки: правила шаблону — у `schedule_common.py`. Вміст документа не логується.
"""

import io
import re
from typing import Any

import openpyxl  # type: ignore[import-untyped]  # пакет не постачає типів, а залежність types-openpyxl не додаємо

from app.parsers.schedule_common import RawRow, ScheduleParseError, build_schedule, cell_text, recognise_header
from app.parsers.schedule_ooxml_container import check_package

# Розмір книги: шаблон має шість колонок, а реальні розклади — сотні рядків і один-два аркуші. Без цих меж один файл
# малого розміру (клітинка в далекому рядку, щільний чи багатоаркушний файл, діапазон об'єднання на мільйон рядків)
# вичерпує час і пам'ять процесу: `openpyxl` створює об'єкт для кожної клітинки, кожної клітинки діапазону
# об'єднання, а `iter_rows` — для кожної позиції сітки до найдальшої клітинки (навіть порожньої).
# Ліміти діють на кожну XML-частину з клітинками чи `sheetData`, а не лише на аркуші за зв'язками книги: роль частини
# за іменем, розширенням, коренем чи `Type` зв'язку не береться до уваги.
# XML-прохід до `load_workbook` відхиляє те, що вже було б дорого створити; сітку `iter_rows` додатково перевіряє
# `_check_grid` за розмірами самої бібліотеки (після `load_workbook`, до читання). Ліміти записів — після розбору.
MAX_SHEET_ROWS = 10_000  # для клітинок зі значенням
MAX_SHEET_COLUMNS = 30  # для клітинок зі значенням
MAX_BOOK_CELLS = 100_000  # усі клітинки (елементи `<c>`) усіх аркушів разом, з порожніми відформатованими
# Позицій сітки, які створить `iter_rows` для всіх аркушів разом: один аркуш на повний розмір 10 000 × 30.
MAX_GRID_CELLS = MAX_SHEET_ROWS * MAX_SHEET_COLUMNS
MAX_SHEETS = 20
MAX_MERGED_CELLS = 100_000
_MERGE_REF_RE = re.compile(r"([A-Z]{1,5})(\d{1,9}):([A-Z]{1,5})(\d{1,9})")
# Адреса клітинки за граматикою `openpyxl` (`coordinate_from_string`): без урахування регістру, з необов'язковим `$`,
# цифри без верхньої межі. Вужча граматика пропускала б клітинки, які бібліотека читає (четверте рев'ю, Б-1).
_CELL_REF_RE = re.compile(r"\$?([A-Za-z]{1,3})\$?(\d+)")
_MAX_REF_CHARS = 40
_WORKBOOK_PART = "xl/workbook.xml"
_LARGE_ROOTS = frozenset({"worksheet", "sst"})  # аркуш і `sharedStrings`: більший ліміт розміру й елементів


def _column_number(letters: str) -> int:
    number = 0
    for letter in letters:
        number = number * 26 + ord(letter) - ord("A") + 1
    return number


class _BookLimits:
    """Правила книги для кожного елемента кожної XML-частини.

    Лічильники ведуться по всіх частинах разом: частина з клітинками чи діапазонами об'єднання, хоч би як вона
    називалася й на що б не посилалася книга, входить у ті самі ліміти.
    """

    def __init__(self) -> None:
        self._merged_cells = 0
        self._cells = 0
        self._sheets = 0
        self._grid = 0
        self._max_row = 0
        self._max_column = 0
        self._pending: tuple[int, int] | None = None
        self._has_value = False

    def start_part(self, _name: str) -> None:
        self._pending = None
        self._max_row = 0
        self._max_column = 0

    def element(self, name: str, attrib: dict[str, str]) -> None:
        if name == "sheetData":  # аркуш — це `sheetData`, а не корінь `worksheet`: `openpyxl` шукає саме його
            self._sheets += 1
            if self._sheets > MAX_SHEETS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_SHEETS")
        elif name == "mergeCell":
            self._merge(attrib.get("ref", ""))
        elif name == "c":
            self._cells += 1
            if self._cells > MAX_BOOK_CELLS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
            self._pending = self._position(attrib.get("r"))
            if self._pending is not None:
                self._max_column = max(self._max_column, self._pending[0])
                self._max_row = max(self._max_row, self._pending[1])
            self._has_value = False
        elif name in ("v", "is"):
            self._has_value = True

    def end(self, name: str) -> None:
        if name == "c":
            if self._pending is not None and self._has_value:
                column, row = self._pending
                if column > MAX_SHEET_COLUMNS or row > MAX_SHEET_ROWS:
                    raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
            self._pending = None

    def end_part(self, _name: str) -> None:
        """Сітка, яку створить `iter_rows` для частини (в межах лімітів, порожні клітинки теж)."""
        self._grid += min(self._max_row, MAX_SHEET_ROWS) * min(self._max_column, MAX_SHEET_COLUMNS)
        if self._grid > MAX_GRID_CELLS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")

    @staticmethod
    def _position(ref: str | None) -> tuple[int, int] | None:
        """(колонка, рядок) за адресою клітинки `AB12`; без адреси чи з адресою поза граматикою — None.

        Задовга адреса (понад `_MAX_REF_CHARS` знаків) не буває справжньою: вона вважається такою, що лежить за межами.
        """
        if ref is None:
            return None
        if len(ref) > _MAX_REF_CHARS:
            return (MAX_SHEET_COLUMNS + 1, MAX_SHEET_ROWS + 1)
        match = _CELL_REF_RE.fullmatch(ref)
        return (_column_number(match.group(1).upper()), int(match.group(2))) if match else None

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
        on_part=limits.start_part,
        on_element=limits.element,
        on_end=limits.end,
        on_part_end=limits.end_part,
        large_roots=_LARGE_ROOTS,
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


def _check_grid(workbook: Any) -> None:
    """Сітка, яку створить `iter_rows`, за розмірами самої бібліотеки (`max_row`, `max_column` усіх аркушів).

    Завершальна перевірка до читання: вона не залежить від того, як адресу клітинки записано у файлі, тож закриває
    будь-який обхід XML-проходу (регістр, `$`, довгі цифри, клітинка без `r`). Об'єкти клітинок уже створено, але їх
    не більше за `MAX_BOOK_CELLS`; перевіряється те, що додасть читання: позиції сітки для порожніх клітинок.
    """
    grid = sum(
        min(sheet.max_row, MAX_SHEET_ROWS) * min(sheet.max_column, MAX_SHEET_COLUMNS) for sheet in workbook.worksheets
    )
    if grid > MAX_GRID_CELLS:
        raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")


def parse_schedule_xlsx(content: bytes) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Повертає (SchedulePayload, попередження) або кидає ScheduleParseError."""
    _check_container(content)
    try:
        workbook = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    except Exception as exc:  # openpyxl кидає різні винятки для пошкоджених книг
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc

    try:
        _check_grid(workbook)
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
