"""Власний читач XLSX: значення клітинок, спільні рядки, діапазони об'єднання, порядок аркушів.

Замінює `openpyxl` у парсері розкладів (рішення за п'ятим ШІ-рев'ю PR #137). Бібліотека читає частини файлу за
кожним посиланням (діапазон гіперпосилання, повторний `<sheet>`, повторний зв'язок, кожен якір малюнка), а наша
перевірка бачила кожну частину один раз, тож файл у десятки кілобайтів давав десятки секунд і гігабайт пам'яті.
Тут перевірка і читання — один прохід: відкриваються лише `workbook.xml`, його зв'язки, `sharedStrings` (якщо є)
й аркуші, кожна частина один раз; гіперпосилання, коментарі, малюнки, зведені таблиці, стилі й зовнішні посилання
не відкриваються зовсім. Аркуші читаються ліниво: споживач зупиняється на першому аркуші з шаблоном.

Відмінності від `openpyxl` (`data_only=True`), узгоджені для розкладів: стилі не читаються, тож числова дата лишається
порядковим номером (`t="d"` — текстом ISO); текст клітинки довший за `MAX_CELL_TEXT_CHARS` чи сума текстів усієї
книги понад `MAX_BOOK_TEXT_CHARS` — `IMPORT_LIMIT_EXCEEDED`;
значення поза межами аркуша не губляться, а відхиляються. Порожні відформатовані клітинки не читаються й нічого не
коштують. Вміст документа не логується.
"""

import posixpath
import re
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

from app.parsers.schedule_common import ScheduleParseError
from app.parsers.schedule_ooxml_container import (
    Budget,
    open_failed,
    open_package,
    read_xml_part,
    too_large,
)

# Межі книги (overview.md §8). Шаблон має шість колонок, реальні розклади — сотні рядків і один-два аркуші.
MAX_SHEET_ROWS = 10_000  # для клітинок зі значенням
MAX_SHEET_COLUMNS = 30  # для клітинок зі значенням
MAX_BOOK_CELLS = 100_000  # клітинок зі значенням в усіх прочитаних аркушах разом
MAX_SHEETS = 20
MAX_MERGED_CELLS = 100_000  # площа всіх діапазонів об'єднання разом
# Реальні клітинки — десятки знаків, але зафіксовані тести hardening вимагають обробки клітинки з 24 000 знаків, тож
# ліміт на клітинку 32 768; від повторних посилань на довгий спільний рядок захищає бюджет усього тексту книги.
MAX_CELL_TEXT_CHARS = 32_768
MAX_NUMBER_CHARS = 30  # довше число лишається текстом
MAX_BOOK_TEXT_CHARS = 4_000_000  # сума довжин усіх значень-рядків, кожне посилання на спільний рядок враховується

WORKBOOK_PART = "xl/workbook.xml"
WORKBOOK_RELS_PART = "xl/_rels/workbook.xml.rels"
_MAX_REF_CHARS = 40
_CELL_REF_RE = re.compile(r"\$?([A-Za-z]{1,3})\$?([0-9]+)")  # `\d` приймав би й нелатинські цифри
_MERGE_REF_RE = re.compile(r"\$?([A-Za-z]{1,3})\$?([0-9]+):\$?([A-Za-z]{1,3})\$?([0-9]+)")
_INT_RE = re.compile(r"[+-]?\d+")
_FLOAT_RE = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
_OUT_OF_BOUNDS = (MAX_SHEET_COLUMNS + 1, MAX_SHEET_ROWS + 1)


@dataclass(frozen=True)
class SheetData:
    """Аркуш: сітка значень (рядки з першого, всі однієї ширини; порожньо, якщо значень немає) і об'єднання."""

    grid: list[list[Any]]
    merges: list[tuple[int, int, int, int]]  # (перший рядок, перша колонка, останній рядок, остання колонка) з 1


class _TooLong:
    """Позначка спільного рядка, довшого за ліміт: сам текст не зберігається, помилка — лише за посиланням на нього."""


_TOO_LONG = _TooLong()


def _text_too_long() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="CELL_TEXT_TOO_LONG")


def _column_number(letters: str) -> int:
    number = 0
    for letter in letters.upper():
        number = number * 26 + ord(letter) - ord("A") + 1
    return number


def _parse_ref(ref: str) -> tuple[int, int] | None:
    """(колонка, рядок) за адресою клітинки; задовга адреса — за межами; адреса без розбору чи з рядком 0 — None.

    Рядки нумеруються з 1, тож `A0` — не адреса. Адреса довша за `_MAX_REF_CHARS` (навіть `A` і самі нулі)
    вважається «за межами» — теж `ScheduleParseError`, а не `IndexError`.
    """
    if len(ref) > _MAX_REF_CHARS:
        return _OUT_OF_BOUNDS
    match = _CELL_REF_RE.fullmatch(ref)
    if match is None:
        return None
    row = int(match.group(2))
    return (_column_number(match.group(1)), row) if row >= 1 else None


def _row_number(ref: str | None, previous: int) -> int:
    if ref is None:
        return previous + 1
    if ref.isascii() and ref.isdigit():
        digits = ref.lstrip("0")  # довжину міряємо без провідних нулів: `0000000000` — це рядок 0, а не «задовгий»
        if not digits:
            raise open_failed()  # рядки нумеруються з 1
        return int(digits) if len(digits) <= 9 else MAX_SHEET_ROWS + 1
    return previous + 1


def _number(text: str) -> Any:
    """Число за правилами `openpyxl`: ціле без `.`/`e`, інакше дробове; нерозпізнане лишається текстом.

    Довше за `MAX_NUMBER_CHARS` знаків — текст: реальні числа в шаблоні короткі, а `int()` на тисячах цифр
    впирається в ліміт Python (`ValueError`), який не має маскуватися під помилку відкриття файлу.
    """
    stripped = text.strip()
    if not stripped:
        return None
    if len(stripped) > MAX_NUMBER_CHARS:
        return text
    if _INT_RE.fullmatch(stripped):
        return int(stripped)
    if _FLOAT_RE.fullmatch(stripped):
        return float(stripped)
    return text


# ---------------------------------------------------------------------------------------------------------------
# Книга, зв'язки, спільні рядки
# ---------------------------------------------------------------------------------------------------------------


class _WorkbookHandler:
    """Записи `<sheet>` у порядку книги: ідентифікатор зв'язку (`r:id`) кожного."""

    def __init__(self) -> None:
        self.sheet_ids: list[str | None] = []

    def start(self, name: str, attrib: dict[str, str]) -> None:
        if name != "sheet":
            return
        if len(self.sheet_ids) >= MAX_SHEETS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_SHEETS")
        self.sheet_ids.append(next((value for key, value in attrib.items() if key.endswith("}id")), None))

    def end(self, name: str) -> None:
        pass

    def data(self, text: str) -> None:
        pass


class _RelationshipsHandler:
    """Зв'язки книги: ідентифікатор → (тип, мета, режим). Перший запис ідентифікатора головніший."""

    def __init__(self) -> None:
        self.items: dict[str, tuple[str, str, str]] = {}

    def start(self, name: str, attrib: dict[str, str]) -> None:
        if name == "Relationship" and "Id" in attrib:
            self.items.setdefault(
                attrib["Id"], (attrib.get("Type", ""), attrib.get("Target", ""), attrib.get("TargetMode", ""))
            )

    def end(self, name: str) -> None:
        pass

    def data(self, text: str) -> None:
        pass


class _SharedStringsHandler:
    """`<si>` → текст: усі `<t>` самого запису й форматованих фрагментів `<r>`, без фонетичних `<rPh>`."""

    def __init__(self) -> None:
        self.items: list[str | _TooLong] = []
        self._stack: list[str] = []
        self._parts: list[str] | None = None
        self._length = 0
        self._phonetic = 0
        self._too_long = False

    def start(self, name: str, attrib: dict[str, str]) -> None:
        self._stack.append(name)
        if name == "si":
            self._parts, self._length, self._too_long = [], 0, False
        elif name == "rPh":
            self._phonetic += 1

    def data(self, text: str) -> None:
        if self._parts is None or self._phonetic or self._too_long or len(self._stack) < 2:
            return
        if self._stack[-1] != "t" or self._stack[-2] not in ("si", "r"):
            return
        self._length += len(text)
        if self._length > MAX_CELL_TEXT_CHARS:
            self._too_long, self._parts = True, []  # довгий текст не зберігаємо
        else:
            self._parts.append(text)

    def end(self, name: str) -> None:
        self._stack.pop()
        if name == "rPh":
            self._phonetic -= 1
        elif name == "si" and self._parts is not None:
            self.items.append(_TOO_LONG if self._too_long else "".join(self._parts))
            self._parts = None


# ---------------------------------------------------------------------------------------------------------------
# Аркуш
# ---------------------------------------------------------------------------------------------------------------


class _Book:
    """Лічильники всієї книги: аркуші читаються по одному, а межі діють на всі разом."""

    def __init__(self) -> None:
        self.cells = 0
        self.text = 0
        self.merged_area = 0


class _SheetHandler:
    def __init__(self, shared: list[str | _TooLong], book: _Book) -> None:
        self._shared = shared
        self._book = book
        self._cells: dict[tuple[int, int], Any] = {}
        self._merges: list[tuple[int, int, int, int]] = []
        self._stack: list[str] = []
        self._row = 0
        self._column = 0
        self._cell: _Cell | None = None
        self._in_inline = False
        self._phonetic = 0

    def start(self, name: str, attrib: dict[str, str]) -> None:
        self._stack.append(name)
        if name == "row":
            self._row = _row_number(attrib.get("r"), self._row)
            self._column = 0
        elif name == "c":
            self._column += 1
            ref = attrib.get("r")
            position = _parse_ref(ref) if ref is not None else (self._column, self._row)
            if position is not None:
                self._column = position[0] if ref is not None else self._column
            self._cell = _Cell(attrib.get("t"), position)
        elif name == "mergeCell":
            self._merge(attrib.get("ref", ""))
        elif name == "is" and self._cell is not None:
            self._in_inline = True
        elif name == "rPh" and self._in_inline:
            self._phonetic += 1

    def data(self, text: str) -> None:
        cell = self._cell
        if cell is None or len(self._stack) < 2:
            return
        if self._stack[-1] == "v" and self._stack[-2] == "c":
            cell.add_value(text)
        elif self._in_inline and not self._phonetic and self._stack[-1] == "t" and self._stack[-2] in ("is", "r"):
            cell.add_inline(text)

    def end(self, name: str) -> None:
        self._stack.pop()
        if name == "is":
            self._in_inline = False
        elif name == "rPh" and self._phonetic:
            self._phonetic -= 1
        elif name == "c" and self._cell is not None:
            self._finish_cell(self._cell)
            self._cell = None

    def _finish_cell(self, cell: "_Cell") -> None:
        value = cell.value(self._shared)
        if value is None or value == "":
            return  # порожня клітинка (навіть відформатована) нічого не коштує
        if cell.position is None:
            raise open_failed()  # значення з адресою, яку не розібрати: `openpyxl` теж не відкрив би такий файл
        column, row = cell.position
        if column > MAX_SHEET_COLUMNS or row > MAX_SHEET_ROWS:
            raise too_large()
        self._book.cells += 1
        if isinstance(value, str):
            self._book.text += len(value)  # кожне посилання на спільний рядок враховується окремо
        if self._book.cells > MAX_BOOK_CELLS or self._book.text > MAX_BOOK_TEXT_CHARS:
            raise too_large()
        self._cells[(row, column)] = value

    def _merge(self, ref: str) -> None:
        match = _MERGE_REF_RE.fullmatch(ref) if len(ref) <= _MAX_REF_CHARS else None
        if match is None:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="INVALID_MERGE")
        first_col, first_row = _column_number(match.group(1)), int(match.group(2))
        last_col, last_row = _column_number(match.group(3)), int(match.group(4))
        top, bottom = sorted((first_row, last_row))
        left, right = sorted((first_col, last_col))
        if top < 1:  # рядки нумеруються з 1: діапазон з рядком 0 далі дав би `grid[-1]`
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="INVALID_MERGE")
        self._book.merged_area += (bottom - top + 1) * (right - left + 1)
        if self._book.merged_area > MAX_MERGED_CELLS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="MERGED_RANGE_TOO_LARGE")
        self._merges.append((top, left, bottom, right))

    def result(self) -> SheetData:
        if not self._cells:
            return SheetData([], self._merges)
        rows = max(row for row, _ in self._cells)
        width = max(column for _, column in self._cells)
        grid: list[list[Any]] = [[None] * width for _ in range(rows)]
        for (row, column), value in self._cells.items():
            grid[row - 1][column - 1] = value
        return SheetData(grid, self._merges)


class _Cell:
    """Клітинка в розборі: тип, адреса й текст `<v>` та `<is>`, обмежені за довжиною."""

    def __init__(self, kind: str | None, position: tuple[int, int] | None) -> None:
        self.kind = kind
        self.position = position
        self._value: list[str] = []
        self._inline: list[str] = []
        self._value_length = 0
        self._inline_length = 0

    def add_value(self, text: str) -> None:
        self._value_length += len(text)
        if self._value_length > MAX_CELL_TEXT_CHARS:
            raise _text_too_long()
        self._value.append(text)

    def add_inline(self, text: str) -> None:
        self._inline_length += len(text)
        if self._inline_length > MAX_CELL_TEXT_CHARS:
            raise _text_too_long()
        self._inline.append(text)

    def value(self, shared: list[str | _TooLong]) -> Any:
        text = "".join(self._value)
        kind = self.kind
        if kind == "inlineStr":
            return "".join(self._inline)
        if kind == "s":
            index = int(text) if text.strip().isascii() and text.strip().isdigit() else -1
            item = shared[index] if 0 <= index < len(shared) else None
            if isinstance(item, _TooLong):
                raise _text_too_long()
            return item
        if kind in ("str", "e", "d"):
            return text
        if kind == "b":
            return None if not text.strip() else text.strip().lower() not in ("0", "false")
        return _number(text)  # `n` і клітинка без типу


# ---------------------------------------------------------------------------------------------------------------
# Читання книги
# ---------------------------------------------------------------------------------------------------------------


def _resolve(names: set[str], target: str) -> str | None:
    """Частина за `Target` зв'язку: абсолютний шлях або відносно `xl/`. Спершу буквальне ім'я, потім нормалізоване."""
    literal = target.lstrip("/") if target.startswith("/") else f"xl/{target}"
    if literal in names:
        return literal
    normal = posixpath.normpath(literal)
    return normal if normal in names else None


def iter_sheets(content: bytes) -> Iterator[SheetData]:
    """Аркуші книги в її порядку; кожен читається, коли його запитали. Кидає `ScheduleParseError`.

    Аркуш — запис `<sheet>`, зв'язок якого має тип `worksheet`. Кожна частина пакета відкривається не більше одного
    разу: `workbook.xml`, його зв'язки, `sharedStrings` і кожен аркуш — різні частини, а зв'язок на вже відкриту
    (аркуш чи `sharedStrings` з `Target="workbook.xml"`, один файл для двох аркушів) — помилка файлу. Незнайдена
    частина чи зв'язок — теж. Інші частини пакета не відкриваються.
    """
    with open_package(content, WORKBOOK_PART) as archive:
        budget = Budget()
        names = set(archive.namelist())
        opened = {WORKBOOK_PART, WORKBOOK_RELS_PART}

        def claim(part: str | None) -> str:
            if part is None or part in opened:
                raise open_failed()  # частина двічі: так розбір множиться, тож один файл не має двох близнюків
            opened.add(part)
            return part

        workbook = _WorkbookHandler()
        read_xml_part(archive, WORKBOOK_PART, workbook, budget)
        relationships = _RelationshipsHandler()
        read_xml_part(archive, WORKBOOK_RELS_PART, relationships, budget)

        sheet_parts: list[str] = []
        for relationship_id in workbook.sheet_ids:
            relationship = relationships.items.get(relationship_id) if relationship_id else None
            if relationship is None:
                raise open_failed()
            kind, target, mode = relationship
            if mode == "External" or not kind.endswith("/worksheet"):
                continue  # листок діаграми й інше не є аркушем із клітинками
            sheet_parts.append(claim(_resolve(names, target)))

        shared: list[str | _TooLong] = []
        for kind, target, mode in relationships.items.values():
            if kind.endswith("/sharedStrings") and mode != "External":
                part = claim(_resolve(names, target))
                strings = _SharedStringsHandler()
                read_xml_part(archive, part, strings, budget, large=True)
                shared = strings.items
                break

        book = _Book()
        for part in sheet_parts:
            handler = _SheetHandler(shared, book)
            read_xml_part(archive, part, handler, budget, large=True)
            yield handler.result()
