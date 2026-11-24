"""Безпечне читання частин пакета OOXML (XLSX, надалі DOCX) (data-model.md §6.3.1, overview.md §8).

Спільне для форматів: відкриття ZIP, обмеження кількості записів і розміру, потокове читання **однієї** XML-частини
справжнім парсером (`defusedxml`) без побудови дерева. Модуль не знає, що в частинах лежить: це справа читача формату.

Чому так. Раніше перевірка проходила всі частини файлу, а потім `openpyxl` читав їх за власними правилами, і кожне
посилання у файлі (діапазон гіперпосилання, повторний `<sheet>`, повторний зв'язок) множило роботу бібліотеки, якої
перевірка не бачила. Тепер читач формату відкриває лише ті частини, що йому потрібні, кожну один раз і через
`read_xml_part`; усе інше не читається, тож шкоди завдати не може. Кожна прочитана частина:

- розбирається потоково й лише як UTF-8: UTF-16/UTF-32 відхиляються за першими байтами, бо парсер сам відрізняє їх
  за BOM чи `\\0<` і примусове кодування ігнорує;
- не може мати DTD, сутностей, коментарів чи інструкцій обробки: вони не потрібні документу й ховають вміст;
- обмежена за розміром і кількістю елементів (аркуш і `sharedStrings` більші, службові частини менші), а всі частини
  разом — за обсягом, кількістю елементів і часом.

Вміст документа не логується.
"""

import io
import time
import zipfile
import zlib
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any, Protocol
from xml.etree.ElementTree import ParseError

from defusedxml import DefusedXmlException  # type: ignore[import-untyped]  # пакет не постачає типів
from defusedxml.ElementTree import XMLParser  # type: ignore[import-untyped]

from app.parsers.schedule_common import ScheduleParseError

MAX_UNPACKED_BYTES = 50 * 1024 * 1024  # overview.md §8: розпакований вміст файлу за заголовками архіву
# Реальні частини розкладу малі (аркуш ~50 КБ, книга й зв'язки менше кілобайта); ліміти на порядки більші, але не
# дозволяють файлу малого розміру зайняти парсер на десятки секунд і сотні мегабайтів (рев'ю PR #137).
MAX_ZIP_ENTRIES = 2000
MAX_XML_PART_BYTES = 8 * 1024 * 1024  # аркуш і `sharedStrings`
MAX_XML_PART_BYTES_OTHER = 2 * 1024 * 1024  # книга, зв'язки та інші службові частини
MAX_XML_TOTAL_BYTES = 16 * 1024 * 1024  # усі прочитані частини разом
MAX_ELEMENTS_PER_PART = 50_000
MAX_ELEMENTS_PER_LARGE_PART = 300_000  # 100 000 клітинок із `<c>` і `<v>` — це 200 000 елементів
MAX_XML_ELEMENTS = 600_000  # у всьому файлі
MAX_SCAN_SECONDS = 5.0  # страхівка від повільної libexpat; на звичайному файлі читання триває соті частки секунди
_CHUNK_BYTES = 64 * 1024
_WHITESPACE = b" \t\r\n"

# ValueError охоплює UnicodeDecodeError: `zipfile` кидає його, коли ім'я запису позначено як UTF-8, але не є ним.
CONTAINER_ERRORS = (zipfile.BadZipFile, zlib.error, OSError, EOFError, RuntimeError, NotImplementedError, ValueError)


# Причини записано літералами в кожному конструкторі: `test_parser_reasons_are_found_in_source` шукає саме їх.
def too_large() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")


def open_failed() -> ScheduleParseError:
    return ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")


def _too_many_parts() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_PARTS")


def _scan_timeout() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SCAN_TIMEOUT")


class XmlHandler(Protocol):
    """Що читач формату отримує від парсера: локальні імена елементів (без простору імен) і текст.

    Імена атрибутів передаються як є, зі своїми просторами імен (`{ns}id`).
    """

    def start(self, name: str, attrib: dict[str, str]) -> None: ...

    def end(self, name: str) -> None: ...

    def data(self, text: str) -> None: ...


class Budget:
    """Скільки елементів, байтів XML і секунд витрачають усі прочитані частини файлу разом."""

    def __init__(self) -> None:
        self.elements = MAX_XML_ELEMENTS
        self.xml_bytes = MAX_XML_TOTAL_BYTES
        self.deadline = time.monotonic() + MAX_SCAN_SECONDS

    def spend_element(self) -> None:
        self.elements -= 1
        if self.elements < 0:
            raise too_large()

    def spend_bytes(self, count: int) -> None:
        self.xml_bytes -= count
        if self.xml_bytes < 0:
            raise too_large()

    def check_time(self) -> None:
        if time.monotonic() > self.deadline:
            raise _scan_timeout()


class _XmlTarget:
    """Цільовий об'єкт парсера: не будує дерева, передає читачеві елементи й текст, веде бюджети."""

    def __init__(self, handler: XmlHandler, budget: Budget, max_elements: int) -> None:
        self._handler = handler
        self._budget = budget
        self._left = max_elements

    def start(self, tag: str, attrib: dict[str, str]) -> None:
        self._budget.spend_element()
        self._left -= 1
        if self._left < 0:
            raise too_large()
        self._handler.start(tag.rpartition("}")[2], attrib)

    def end(self, tag: str) -> None:
        self._handler.end(tag.rpartition("}")[2])

    def data(self, data: str) -> None:
        self._handler.data(data)

    def comment(self, text: str) -> None:
        raise open_failed()

    def pi(self, target: str, data: str | None) -> None:
        raise open_failed()

    def close(self) -> None:
        pass


def _is_wide_encoding(head: bytes) -> bool:
    """UTF-16/UTF-32 XML: BOM або перша пара «`<` чи пробіл і NUL»."""
    if head[:2] in (b"\xff\xfe", b"\xfe\xff") or head[:4] == b"\x00\x00\xfe\xff":
        return True
    significant = b"<" + _WHITESPACE
    pair = head[:2]
    if len(pair) == 2 and ((pair[1] == 0 and pair[0] in significant) or (pair[0] == 0 and pair[1] in significant)):
        return True
    return head[:4] in (b"<\x00\x00\x00", b"\x00\x00\x00<")


@contextmanager
def open_package(content: bytes, main_part: str) -> Iterator[zipfile.ZipFile]:
    """Відкриває ZIP і перевіряє його до читання будь-якої частини.

    `main_part` — обов'язкова частина формату (`xl/workbook.xml`); її відсутність — `UNSUPPORTED_FILE_FORMAT`.
    Тип визначається за вмістом, а не за розширенням файлу.
    """
    if not content.startswith(b"PK"):
        raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except CONTAINER_ERRORS as exc:
        raise open_failed() from exc
    try:
        infos = archive.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise _too_many_parts()
        if main_part not in archive.namelist():
            raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
        if sum(info.file_size for info in infos) > MAX_UNPACKED_BYTES:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
        yield archive
    finally:
        archive.close()


def read_xml_part(
    archive: zipfile.ZipFile, name: str, handler: XmlHandler, budget: Budget, *, large: bool = False
) -> None:
    """Читає одну XML-частину потоково й передає елементи та текст `handler`.

    `large` — аркуш чи `sharedStrings`: їм дозволено більший розмір і більше елементів. Відсутня частина, збій
    розпакування чи розбору — `FILE_OPEN_FAILED`, сутності — `XML_ENTITIES`, перевищення — `IMPORT_LIMIT_EXCEEDED`.
    """
    byte_limit = MAX_XML_PART_BYTES if large else MAX_XML_PART_BYTES_OTHER
    target = _XmlTarget(handler, budget, MAX_ELEMENTS_PER_LARGE_PART if large else MAX_ELEMENTS_PER_PART)
    parser: Any = XMLParser(target=target, encoding="utf-8", forbid_dtd=True, forbid_entities=True)
    try:
        info = archive.getinfo(name)
        part_bytes = 0
        with archive.open(info) as member:
            while chunk := member.read(_CHUNK_BYTES):
                budget.check_time()
                if part_bytes == 0 and _is_wide_encoding(chunk):
                    raise open_failed()
                part_bytes += len(chunk)
                budget.spend_bytes(len(chunk))
                if part_bytes > byte_limit:
                    raise too_large()
                parser.feed(chunk)
            parser.close()
    except DefusedXmlException as exc:  # це ValueError: ловиться раніше за CONTAINER_ERRORS
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="XML_ENTITIES") from exc
    except KeyError as exc:
        raise open_failed() from exc
    except ParseError as exc:
        raise open_failed() from exc
    except CONTAINER_ERRORS as exc:
        raise open_failed() from exc
