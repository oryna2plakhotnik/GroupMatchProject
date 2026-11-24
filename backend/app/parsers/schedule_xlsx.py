"""Розбір розкладу XLSX (data-model.md §6.3.1, епік 4, частина 4.1).

Клітинки читає власний читач `schedule_xlsx_reader` (без `openpyxl`): правила шаблону — у `schedule_common.py`.
Вміст документа не логується.
"""

from typing import Any

from app.parsers.schedule_common import RawRow, ScheduleParseError, build_schedule, cell_text, recognise_header
from app.parsers.schedule_xlsx_reader import iter_sheets


def _find_header(grid: list[list[Any]]) -> tuple[int, dict[str, int]] | None:
    """Перший рядок аркуша (з 1), у якому розпізнано заголовки шаблону, і індекси колонок."""
    for number, values in enumerate(grid, start=1):
        columns = recognise_header([cell_text(value) for value in values])
        if columns:
            return number, columns
    return None


def _apply_merges(merges: list[tuple[int, int, int, int]], grid: list[list[Any]], header_row: int) -> None:
    """Об'єднання по вертикалі поширює значення верхньої клітинки на всі рядки діапазону під заголовком.

    Горизонтальні об'єднання під заголовком не підтримуються, над заголовком (шапка) не враховуються.
    """
    for min_row, min_col, max_row, max_col in merges:
        if max_row <= header_row:
            continue
        if min_col != max_col:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="HORIZONTAL_MERGE")
        if min_row > len(grid):
            continue
        column = min_col - 1
        top_row = grid[min_row - 1]
        top = top_row[column] if column < len(top_row) else None
        for number in range(max(min_row + 1, header_row + 1), min(max_row, len(grid)) + 1):
            row = grid[number - 1]
            if column < len(row):
                row[column] = top


def _raw_text(values: list[Any], index: int | None) -> str | None:
    if index is None or index >= len(values):
        return None
    return cell_text(values[index])


def parse_schedule_xlsx(content: bytes) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Повертає (SchedulePayload, попередження) або кидає ScheduleParseError."""
    for sheet_number, sheet in enumerate(iter_sheets(content), start=1):
        grid = sheet.grid
        found = _find_header(grid)
        if found is None:
            continue
        header_row, columns = found
        _apply_merges(sheet.merges, grid, header_row)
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
    raise ScheduleParseError("FILE_PARSE_FAILED", reason="TEMPLATE_NOT_RECOGNISED")
