"""Перевірка контейнера OOXML (XLSX, надалі DOCX) до розбору документа (data-model.md §6.3.1, overview.md §8).

Спільна для форматів: розмір, пошкодження, XML-сутності й обмеження розміру вмісту. Перевірка не покладається на
регулярні вирази по сирих байтах і на розташування частин: кожна частина, що виглядає як XML, розбирається справжнім
парсером (`defusedxml`) потоково й без побудови дерева, а правила формату отримують елементи через `on_element`.
Так файл не обходить перевірку ні перейменуванням частини, ні кодуванням, ні префіксом простору імен.
Вміст документа не логується.
"""

import io
import zipfile
import zlib
from collections.abc import Callable
from typing import Any
from xml.etree.ElementTree import ParseError

from defusedxml import DefusedXmlException  # type: ignore[import-untyped]  # пакет не постачає типів
from defusedxml.ElementTree import XMLParser  # type: ignore[import-untyped]

from app.parsers.schedule_common import ScheduleParseError

MAX_UNPACKED_BYTES = 50 * 1024 * 1024  # overview.md §8
# Скільки елементів XML обробляє перевірка в усьому файлі: файл на 50 MiB із самих порожніх тегів інакше займав би
# парсер надовго. Справжній розклад має кілька тисяч елементів.
MAX_XML_ELEMENTS = 1_000_000
_CHUNK_BYTES = 64 * 1024
_SNIFF_BYTES = 4096
_UTF8_BOM = b"\xef\xbb\xbf"
_UTF16_MARKS = (b"\xff\xfe", b"\xfe\xff")

# ValueError охоплює UnicodeDecodeError: `zipfile` кидає його, коли ім'я запису позначено як UTF-8, але не є ним.
CONTAINER_ERRORS = (zipfile.BadZipFile, zlib.error, OSError, EOFError, RuntimeError, NotImplementedError, ValueError)

OnPart = Callable[[str], None]
OnElement = Callable[[str, dict[str, str]], None]


class _XmlTarget:
    """Цільовий об'єкт парсера: не будує дерева, лише передає елементи правилам формату."""

    def __init__(self, on_element: OnElement | None, budget: "_ElementBudget") -> None:
        self._on_element = on_element
        self._budget = budget

    def start(self, tag: str, attrib: dict[str, str]) -> None:
        self._budget.spend()
        if self._on_element is not None:
            self._on_element(tag.rpartition("}")[2], attrib)

    def end(self, tag: str) -> None:
        pass

    def data(self, data: str) -> None:
        pass

    def comment(self, text: str) -> None:
        pass

    def close(self) -> None:
        pass


class _ElementBudget:
    def __init__(self) -> None:
        self._left = MAX_XML_ELEMENTS

    def spend(self) -> None:
        self._left -= 1
        if self._left < 0:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")


def _looks_like_xml(head: bytes, name: str) -> bool:
    """Частина вважається XML за вмістом, а не за розширенням: `openpyxl` читає аркуш із будь-якого імені.

    Кодування UTF-16 відхиляється: офісні програми пишуть UTF-8, а інше кодування ховає вміст від перевірок по байтах.
    """
    if head.startswith(_UTF16_MARKS) or head.startswith(b"<\x00"):
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")
    text = head.removeprefix(_UTF8_BOM).lstrip(b" \t\r\n")
    return text.startswith(b"<") or name.endswith((".xml", ".rels"))


def check_package(
    content: bytes,
    main_part: str,
    *,
    on_part: OnPart | None = None,
    on_element: OnElement | None = None,
) -> None:
    """Перевіряє ZIP-контейнер і розбирає кожну XML-частину потоково.

    `main_part` — обов'язкова частина формату (`xl/workbook.xml`); її відсутність — `UNSUPPORTED_FILE_FORMAT`.
    `on_part(name)` викликається перед кожною XML-частиною, `on_element(localname, attrib)` — для кожного елемента.
    Правила формату можуть кидати `ScheduleParseError`. Тип визначається за вмістом, а не за розширенням.
    """
    if not content.startswith(b"PK"):
        raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except CONTAINER_ERRORS as exc:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc
    with archive:
        if main_part not in archive.namelist():
            raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
        infos = archive.infolist()
        if sum(info.file_size for info in infos) > MAX_UNPACKED_BYTES:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
        try:
            _scan_parts(archive, infos, on_part, on_element)
        except CONTAINER_ERRORS as exc:
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc


def _scan_parts(
    archive: zipfile.ZipFile, infos: list[zipfile.ZipInfo], on_part: OnPart | None, on_element: OnElement | None
) -> None:
    total = 0
    budget = _ElementBudget()
    for info in infos:
        if info.is_dir():
            continue
        parser: Any = None
        with archive.open(info) as member:
            first = True
            while chunk := member.read(_CHUNK_BYTES):
                total += len(chunk)  # заявлений розмір у заголовку архіву може не збігатися з реальним
                if total > MAX_UNPACKED_BYTES:
                    raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
                if first:
                    first = False
                    if _looks_like_xml(chunk[:_SNIFF_BYTES], info.filename):
                        if on_part is not None:
                            on_part(info.filename)
                        parser = XMLParser(target=_XmlTarget(on_element, budget), forbid_dtd=True, forbid_entities=True)
                if parser is not None:
                    _feed(parser, chunk)
            if parser is not None:
                _close(parser)


def _feed(parser: Any, chunk: bytes) -> None:
    try:
        parser.feed(chunk)
    except DefusedXmlException as exc:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="XML_ENTITIES") from exc
    except ParseError as exc:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc


def _close(parser: Any) -> None:
    try:
        parser.close()
    except ParseError as exc:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED") from exc
