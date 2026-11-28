"""Розбір розкладу DOCX (data-model.md §6.3.1, епік 4, частина 4.7).

DOCX має ту саму логічну структуру шаблону, що й XLSX: таблиця з рядком заголовків, `RawRow` і спільне ядро
(`schedule_common.build_schedule`). Читається лише `word/document.xml`, потоково й через спільний захищений читач
(`schedule_ooxml_container`): без `python-docx`, бо бібліотека не відхиляє вкладених сутностей, а `Table.cell()`
повторює об'єднані клітинки. Решта частин пакета не відкривається, тож шкоди завдати не може.

Правила таблиці:

- береться перша таблиця документа з розпізнаним рядком заголовків; інші таблиці й текст поза таблицею ігноруються,
  окрім абзаців перед таблицею (з них визначається семестр);
- вертикальне об'єднання (`vMerge`) поширює значення верхньої клітинки на рядки діапазону;
- горизонтальне об'єднання (`gridSpan`) у рядках під заголовком і вкладена таблиця — `FILE_PARSE_FAILED`;
- рядок, що повторює рядок заголовків (Word повторює його на кожній сторінці), пропускається без попередження;
- клітинка — це її абзаци, розділені `\\n`; розрив рядка всередині абзацу теж дає `\\n`.

Вміст документа не логується.
"""

from dataclasses import dataclass, field
from typing import Any

from app.parsers.schedule_common import RawRow, ScheduleParseError, build_schedule, cell_text, recognise_header
from app.parsers.schedule_ooxml_container import Budget, open_package, read_xml_part

_MAIN_PART = "word/document.xml"


@dataclass
class _Cell:
    paragraphs: list[str] = field(default_factory=list)
    vmerge: str | None = None  # "restart", "continue" або None (клітинка не об'єднана по вертикалі)

    @property
    def text(self) -> str:
        return "\n".join(self.paragraphs)


@dataclass
class _Row:
    cells: list[_Cell] = field(default_factory=list)
    has_horizontal_merge: bool = False


@dataclass
class _Table:
    number: int  # порядковий номер серед усіх таблиць документа (з 1)
    rows: list[_Row] = field(default_factory=list)
    has_nested_table: bool = False


def _attribute(attrib: dict[str, str], name: str) -> str | None:
    for key, value in attrib.items():
        if key.rpartition("}")[2] == name:
            return value
    return None


class _DocumentHandler:
    """Збирає таблиці верхнього рівня й абзаци тіла документа. Вкладені таблиці лише позначаються."""

    def __init__(self) -> None:
        self.tables: list[_Table] = []
        # (скільки таблиць завершено до абзацу, текст абзацу) — для рядків шапки перед таблицею
        self.body_paragraphs: list[tuple[int, str]] = []
        self._table: _Table | None = None
        self._table_depth = 0
        self._row: _Row | None = None
        self._cell: _Cell | None = None
        self._textbox_depth = 0
        self._pieces: list[str] | None = None
        self._in_text = False
        self._run_depth = 0

    def _collecting(self) -> bool:
        """Чи потрапляє поточний абзац у результат: тіло документа або клітинка таблиці верхнього рівня."""
        if self._textbox_depth:
            return False
        if self._table_depth == 0:
            return True
        return self._table_depth == 1 and self._cell is not None

    def start(self, name: str, attrib: dict[str, str]) -> None:
        if name == "txbxContent":
            self._textbox_depth += 1
        elif name == "tbl":
            if self._table_depth == 0:
                self._table = _Table(number=len(self.tables) + 1)
            elif self._table is not None:
                self._table.has_nested_table = True
            self._table_depth += 1
        elif self._table_depth == 1 and not self._textbox_depth:
            if name == "tr":
                self._row = _Row()
            elif name == "tc":
                self._cell = _Cell()
            elif name == "gridSpan" and self._row is not None:
                value = _attribute(attrib, "val")
                if value is not None and value.isascii() and value.isdigit() and int(value) > 1:
                    self._row.has_horizontal_merge = True
            elif name == "vMerge" and self._cell is not None:
                self._cell.vmerge = "restart" if _attribute(attrib, "val") == "restart" else "continue"
        if name == "r":
            self._run_depth += 1
        if name == "p" and self._collecting():
            self._pieces = []
        elif self._pieces is None or self._textbox_depth:
            return  # текст текстових полів (txbxContent) не належить клітинці чи абзацу (рев'ю PR #180, п. 1)
        elif name == "t":
            self._in_text = True
        elif name in ("br", "cr"):
            self._pieces.append("\n")
        elif name == "tab" and self._run_depth:  # табуляція у властивостях абзацу (`w:tabs`) — не текст
            self._pieces.append(" ")

    def end(self, name: str) -> None:
        if name == "r":
            self._run_depth -= 1
        if name == "t":
            self._in_text = False
        elif name == "p" and self._pieces is not None and self._collecting():
            text = "".join(self._pieces)
            self._pieces = None
            if self._table_depth == 0:
                self.body_paragraphs.append((len(self.tables), text))
            elif self._cell is not None:
                self._cell.paragraphs.append(text)
        elif name == "txbxContent":
            self._textbox_depth -= 1
        elif name == "tc" and self._table_depth == 1 and self._cell is not None:
            if self._row is not None:
                self._row.cells.append(self._cell)
            self._cell = None
        elif name == "tr" and self._table_depth == 1 and self._row is not None:
            if self._table is not None:
                self._table.rows.append(self._row)
            self._row = None
        elif name == "tbl":
            self._table_depth -= 1
            if self._table_depth == 0 and self._table is not None:
                self.tables.append(self._table)
                self._table = None

    def data(self, text: str) -> None:
        if self._in_text and self._pieces is not None:
            self._pieces.append(text)


def _resolved_rows(table: _Table) -> list[list[str | None]]:
    """Текст клітинок за рядками з розгорнутим вертикальним об'єднанням (`vMerge`)."""
    resolved: list[list[str | None]] = []
    for row in table.rows:
        values: list[str | None] = []
        for index, cell in enumerate(row.cells):
            if cell.vmerge == "continue":
                above = resolved[-1] if resolved else []
                values.append(above[index] if index < len(above) else None)
            else:
                values.append(cell_text(cell.text))
        resolved.append(values)
    return resolved


def _raw_text(values: list[str | None], index: int | None) -> str | None:
    if index is None or index >= len(values):
        return None
    return values[index]


def _find_header(rows: list[list[str | None]]) -> tuple[int, dict[str, int]] | None:
    """Перший рядок таблиці (з 0), у якому розпізнано заголовки шаблону, і індекси колонок."""
    for number, values in enumerate(rows):
        columns = recognise_header(values)
        if columns:
            return number, columns
    return None


def parse_schedule_docx(content: bytes) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Повертає (SchedulePayload, попередження) або кидає ScheduleParseError."""
    handler = _DocumentHandler()
    with open_package(content, _MAIN_PART) as archive:
        read_xml_part(archive, _MAIN_PART, handler, Budget(), large=True)

    for table in handler.tables:
        rows = _resolved_rows(table)
        found = _find_header(rows)
        if found is None:
            continue
        header_index, columns = found
        if table.has_nested_table:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="NESTED_TABLE")
        if any(row.has_horizontal_merge for row in table.rows[header_index + 1 :]):
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="HORIZONTAL_MERGE")

        period_lines = [text for before, text in handler.body_paragraphs if before < table.number and text.strip()]
        period_lines += [text for values in rows[:header_index] for text in values if text]
        raw_rows = [
            RawRow(
                location=f"Таблиця {table.number}, рядок {number}",
                day=_raw_text(values, columns.get("day")),
                time=_raw_text(values, columns.get("time")),
                course=_raw_text(values, columns.get("course")),
                group=_raw_text(values, columns.get("group")),
                weeks=_raw_text(values, columns.get("weeks")),
                room=_raw_text(values, columns.get("room")),
            )
            for number, values in enumerate(rows[header_index + 1 :], start=header_index + 2)
            if recognise_header(values) != columns  # повторений заголовок (Word) — не заняття (§14 п. 13)
        ]
        return build_schedule(raw_rows, period_lines, has_day="day" in columns, has_weeks="weeks" in columns)
    raise ScheduleParseError("FILE_PARSE_FAILED", reason="TEMPLATE_NOT_RECOGNISED")
