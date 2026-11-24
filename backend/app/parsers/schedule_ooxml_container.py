"""Перевірка контейнера OOXML (XLSX, надалі DOCX) до розбору документа (data-model.md §6.3.1, overview.md §8).

Спільна для форматів: розмір, пошкодження, XML-сутності й обмеження вмісту. Головне правило: перевірка не залежить
від того, що файл *стверджує* про свої частини (ім'я, розширення, `Type` зв'язку, `Target`, `Content_Types`), бо
`openpyxl` читає частину так, як на неї посилається книга, а не так, як вона названа. Тому:

- кожна частина, що виглядає як XML за вмістом (перший значущий символ після BOM і будь-якої кількості пробілів — `<`)
  чи має розширення `.xml`, `.rels`, `.psmdcp`, розбирається справжнім парсером (`defusedxml`) потоково, без дерева,
  з однаковими обмеженнями, хоч би як вона називалася;
- частини, які не виглядають як XML (зображення, шрифти, вкладені файли), не розбираються й не відхиляються за
  розширенням: перелік розширень, які пише Office, відкритий (`.svg`, `.odttf`, `.webp`, `.xlsx`…);
- `.vml` зі старих коментарів Excel не є коректним XML (`<br>` без закриття), тож для нього помилку розбору
  ігноруємо, а обмеження (розмір, елементи, сутності) діють так само;
- UTF-16 і UTF-32 відхиляються за першими байтами: парсер сам відрізняє їх за BOM чи `\\0<` і примусове кодування
  ігнорує;
- коментарі й інструкції обробки в XML-частинах відхиляються: вони не потрібні документу й ховають вміст від
  перевірок;
- є загальні бюджети: кількість записів ZIP, розмір XML-частини (аркуш і `sharedStrings` більший, решта менший),
  загальний обсяг XML, елементів і час перевірки.

Правила формату отримують елементи через `on_element`. Вміст документа не логується.
"""

import io
import time
import zipfile
import zlib
from collections.abc import Callable
from typing import Any
from xml.etree.ElementTree import ParseError

from defusedxml import DefusedXmlException  # type: ignore[import-untyped]  # пакет не постачає типів
from defusedxml.ElementTree import XMLParser  # type: ignore[import-untyped]

from app.parsers.schedule_common import ScheduleParseError

MAX_UNPACKED_BYTES = 50 * 1024 * 1024  # overview.md §8
# Реальні частини розкладу малі (аркуш ~50 КБ, `styles` ~25 КБ); ліміти на порядки більші, але не дозволяють файлу
# малого розміру зайняти парсер на десятки секунд і сотні мегабайтів (рев'ю PR #137).
MAX_ZIP_ENTRIES = 2000
MAX_XML_PART_BYTES = 8 * 1024 * 1024  # аркуш (`worksheet`) і `sharedStrings` (`sst`)
MAX_XML_PART_BYTES_OTHER = 2 * 1024 * 1024  # решта XML-частин
MAX_XML_TOTAL_BYTES = 16 * 1024 * 1024  # усі XML-частини разом
MAX_ELEMENTS_PER_PART = 50_000  # `styles`, тема, книга та інші службові частини
MAX_ELEMENTS_PER_LARGE_PART = 300_000  # аркуші й `sharedStrings`: 100 000 клітинок із `<c>` і `<v>` — це 200 000
MAX_XML_ELEMENTS = 600_000  # у всьому файлі
MAX_SCAN_SECONDS = 5.0  # страхівка від повільної libexpat; на звичайному файлі перевірка триває соті частки секунди
_CHUNK_BYTES = 64 * 1024
_UTF8_BOM = b"\xef\xbb\xbf"
_WHITESPACE = b" \t\r\n"
_XML_EXTENSIONS = (".xml", ".rels", ".psmdcp")
_LENIENT_EXTENSIONS = (".vml",)

# ValueError охоплює UnicodeDecodeError: `zipfile` кидає його, коли ім'я запису позначено як UTF-8, але не є ним.
CONTAINER_ERRORS = (zipfile.BadZipFile, zlib.error, OSError, EOFError, RuntimeError, NotImplementedError, ValueError)

OnPart = Callable[[str], None]
OnElement = Callable[[str, dict[str, str]], None]
OnEnd = Callable[[str], None]
OnPartEnd = Callable[[str], None]


# Причини записано літералами в кожному конструкторі: `test_parser_reasons_are_found_in_source` шукає саме їх.
def _too_large() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")


def _too_many_parts() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_PARTS")


def _scan_timeout() -> ScheduleParseError:
    return ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SCAN_TIMEOUT")


def _open_failed() -> ScheduleParseError:
    return ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")


class _Budget:
    """Скільки елементів, байтів XML і секунд витрачає перевірка в усьому файлі."""

    def __init__(self) -> None:
        self.elements = MAX_XML_ELEMENTS
        self.xml_bytes = MAX_XML_TOTAL_BYTES
        self.deadline = time.monotonic() + MAX_SCAN_SECONDS

    def spend_element(self) -> None:
        self.elements -= 1
        if self.elements < 0:
            raise _too_large()

    def spend_bytes(self, count: int) -> None:
        self.xml_bytes -= count
        if self.xml_bytes < 0:
            raise _too_large()

    def check_time(self) -> None:
        if time.monotonic() > self.deadline:
            raise _scan_timeout()


class _XmlTarget:
    """Цільовий об'єкт парсера: не будує дерева, лише передає елементи правилам формату.

    Корінь визначає, скільки елементів і байтів дозволено частині: аркуш і `sharedStrings` — більше, решта — менше.
    Роль частини за іменем чи зв'язками не використовується.
    """

    def __init__(
        self,
        on_element: OnElement | None,
        on_end: OnEnd | None,
        budget: _Budget,
        large_roots: frozenset[str],
    ) -> None:
        self._large_roots = large_roots
        self._on_element = on_element
        self._on_end = on_end
        self._budget = budget
        self._elements_left = MAX_ELEMENTS_PER_PART
        self.byte_limit = MAX_XML_PART_BYTES_OTHER
        self._root_seen = False

    def start(self, tag: str, attrib: dict[str, str]) -> None:
        name = tag.rpartition("}")[2]
        if not self._root_seen:
            self._root_seen = True
            if name in self._large_roots:
                self._elements_left = MAX_ELEMENTS_PER_LARGE_PART
                self.byte_limit = MAX_XML_PART_BYTES
        self._budget.spend_element()
        self._elements_left -= 1
        if self._elements_left < 0:
            raise _too_large()
        if self._on_element is not None:
            self._on_element(name, attrib)

    def end(self, tag: str) -> None:
        if self._on_end is not None:
            self._on_end(tag.rpartition("}")[2])

    def data(self, data: str) -> None:
        pass

    def comment(self, text: str) -> None:
        raise _open_failed()

    def pi(self, target: str, data: str | None) -> None:
        raise _open_failed()

    def close(self) -> None:
        pass


def _is_wide_encoding(head: bytes) -> bool:
    """UTF-16/UTF-32 XML: BOM або перша пара «`<` чи пробіл і NUL». У двійкових даних (PNG, TIFF, EMF, MP4) такого
    немає: вони не починаються з пари «знак XML і NUL»."""
    if head[:2] in (b"\xff\xfe", b"\xfe\xff") or head[:4] == b"\x00\x00\xfe\xff":
        return True
    significant = b"<" + _WHITESPACE
    pair = head[:2]
    if len(pair) == 2 and ((pair[1] == 0 and pair[0] in significant) or (pair[0] == 0 and pair[1] in significant)):
        return True
    return head[:4] in (b"<\x00\x00\x00", b"\x00\x00\x00<")


def check_package(
    content: bytes,
    main_part: str,
    *,
    on_part: OnPart | None = None,
    on_element: OnElement | None = None,
    on_end: OnEnd | None = None,
    on_part_end: OnPartEnd | None = None,
    large_roots: frozenset[str] = frozenset(),
) -> None:
    """Перевіряє ZIP-контейнер і розбирає кожну XML-подібну частину потоково.

    `main_part` — обов'язкова частина формату (`xl/workbook.xml`); її відсутність — `UNSUPPORTED_FILE_FORMAT`.
    `on_part(name)` викликається перед кожною розібраною частиною, `on_element(localname, attrib)` — для кожного
    елемента, `on_end(localname)` — після нього, `on_part_end(name)` — після успішно розібраної частини.
    Правила формату можуть кидати `ScheduleParseError`. `large_roots` — кореневі елементи, частини яких можуть бути
    великими (XLSX: `worksheet`, `sst`; DOCX: `document`); решта частин має менші ліміти розміру й елементів.
    """
    if not content.startswith(b"PK"):
        raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except CONTAINER_ERRORS as exc:
        raise _open_failed() from exc
    with archive:
        infos = archive.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise _too_many_parts()
        if main_part not in archive.namelist():
            raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
        if sum(info.file_size for info in infos) > MAX_UNPACKED_BYTES:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
        try:
            _scan_parts(archive, infos, on_part, on_element, on_end, on_part_end, large_roots)
        except DefusedXmlException as exc:  # це ValueError: ловиться раніше за CONTAINER_ERRORS
            raise ScheduleParseError("FILE_PARSE_FAILED", reason="XML_ENTITIES") from exc
        except ParseError as exc:
            raise _open_failed() from exc
        except CONTAINER_ERRORS as exc:
            raise _open_failed() from exc


def _scan_parts(
    archive: zipfile.ZipFile,
    infos: list[zipfile.ZipInfo],
    on_part: OnPart | None,
    on_element: OnElement | None,
    on_end: OnEnd | None,
    on_part_end: OnPartEnd | None,
    large_roots: frozenset[str],
) -> None:
    total = 0
    budget = _Budget()
    for info in infos:
        if info.is_dir():
            continue
        lower = info.filename.lower()
        known_xml = lower.endswith(_XML_EXTENSIONS)
        lenient = lower.endswith(_LENIENT_EXTENSIONS)
        parser: Any = None
        target: _XmlTarget | None = None
        first = True
        part_bytes = 0
        try:
            with archive.open(info) as member:
                while chunk := member.read(_CHUNK_BYTES):
                    total += len(chunk)  # заявлений розмір у заголовку архіву може не збігатися з реальним
                    if total > MAX_UNPACKED_BYTES:
                        raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
                    budget.check_time()
                    if first and _is_wide_encoding(chunk):
                        raise _open_failed()
                    first = False
                    if target is None:
                        # Тип частини за вмістом: пробіли перед `<` (скільки завгодно) не ховають XML.
                        start = chunk.removeprefix(_UTF8_BOM).lstrip(_WHITESPACE)
                        if not start:
                            continue
                        if not (known_xml or lenient or start.startswith(b"<")):
                            break  # двійкова частина: ні розбирати, ні відхиляти
                        if on_part is not None:
                            on_part(info.filename)
                        target = _XmlTarget(on_element, on_end, budget, large_roots)
                        parser = XMLParser(target=target, encoding="utf-8", forbid_dtd=True, forbid_entities=True)
                        if not known_xml:
                            chunk = start
                    part_bytes += len(chunk)
                    budget.spend_bytes(len(chunk))
                    if part_bytes > target.byte_limit:
                        raise _too_large()
                    parser.feed(chunk)
                if parser is not None:
                    parser.close()
                    if on_part_end is not None:
                        on_part_end(info.filename)
        except ParseError:
            if not lenient:
                raise
