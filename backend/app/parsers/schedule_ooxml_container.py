"""Перевірка контейнера OOXML (XLSX, надалі DOCX) до розбору документа (data-model.md §6.3.1, overview.md §8).

Спільна для форматів: розмір, пошкодження, XML-сутності й обмеження вмісту. Перевірка не покладається на регулярні
вирази по сирих байтах, на розташування чи на вигляд початку частини:

- частини з розширенням `.xml`, `.rels`, `.psmdcp` та ті, які формат оголосив XML (`PackageRules.xml_parts`: аркуші,
  `styles`, `sharedStrings`), розбираються справжнім парсером (`defusedxml`) потоково, без побудови дерева, і лише як
  UTF-8 (UTF-16 і UTF-32 тому не розбираються);
- двійкові частини з короткого переліку розширень (зображення, `.bin`, `.vml`) не розбираються, а частина з невідомим
  розширенням відхиляється: тип не визначається за вмістом, тож його не підробити відступом чи кодуванням;
- коментарі й інструкції обробки в XML-частинах відхиляються: вони не потрібні документу й ховають вміст від
  перевірок, а довгий коментар чи атрибут дає квадратичний час у старих версіях libexpat.

Правила формату отримують елементи через `on_element`. Вміст документа не логується.
"""

import io
import posixpath
import zipfile
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from xml.etree.ElementTree import ParseError

from defusedxml import DefusedXmlException  # type: ignore[import-untyped]  # пакет не постачає типів
from defusedxml.ElementTree import XMLParser  # type: ignore[import-untyped]

from app.parsers.schedule_common import ScheduleParseError

MAX_UNPACKED_BYTES = 50 * 1024 * 1024  # overview.md §8
# Реальні частини розкладу малі (аркуш ~50 КБ, `styles` ~25 КБ), ліміти на порядки більші за них, але не дозволяють
# файлу малого розміру зайняти парсер на десятки секунд і сотні мегабайтів (рев'ю PR #137).
MAX_XML_PART_BYTES = 8 * 1024 * 1024
MAX_ELEMENTS_PER_PART = 50_000  # `styles`, тема, книга та інші службові частини
MAX_ELEMENTS_PER_LARGE_PART = 300_000  # аркуші й `sharedStrings`: 100 000 клітинок із `<c>` і `<v>` — це 200 000
MAX_XML_ELEMENTS = 600_000  # у всьому файлі
_CHUNK_BYTES = 64 * 1024

_XML_EXTENSIONS = (".xml", ".rels", ".psmdcp")
# Двійкові й «майже XML» частини, які Office пише поряд із розміткою. `.vml` зі старих коментарів Excel не є коректним
# XML (`<br>` без закриття), тому його не розбираємо; розмір обмежує загальний ліміт розпакованого вмісту.
_BINARY_EXTENSIONS = (".png", ".jpg", ".jpeg", ".jpe", ".gif", ".bmp", ".tif", ".tiff", ".emf", ".wmf", ".bin", ".vml")

# ValueError охоплює UnicodeDecodeError: `zipfile` кидає його, коли ім'я запису позначено як UTF-8, але не є ним.
CONTAINER_ERRORS = (zipfile.BadZipFile, zlib.error, OSError, EOFError, RuntimeError, NotImplementedError, ValueError)

OnPart = Callable[[str], None]
OnElement = Callable[[str, dict[str, str]], None]
OnEnd = Callable[[str], None]


@dataclass(frozen=True)
class PackageRules:
    """Що формат знає про свої частини.

    `xml_parts` — частини, які обов'язково XML і мають бути `.xml` (аркуші, стилі, рядки): за їхнім іменем тип не
    визначається. `large_parts` — частини, яким дозволено більше елементів (аркуші й `sharedStrings`).
    """

    xml_parts: frozenset[str] = frozenset()
    large_parts: frozenset[str] = frozenset()


Inspect = Callable[[zipfile.ZipFile], PackageRules]


class _ElementBudget:
    """Скільки елементів XML обробляє перевірка в усьому файлі."""

    def __init__(self) -> None:
        self._left = MAX_XML_ELEMENTS

    def spend(self) -> None:
        self._left -= 1
        if self._left < 0:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")


class _XmlTarget:
    """Цільовий об'єкт парсера: не будує дерева, лише передає елементи правилам формату."""

    def __init__(
        self,
        on_element: OnElement | None,
        on_end: OnEnd | None,
        budget: _ElementBudget,
        part_limit: int,
    ) -> None:
        self._on_element = on_element
        self._on_end = on_end
        self._budget = budget
        self._part_left = part_limit

    def start(self, tag: str, attrib: dict[str, str]) -> None:
        self._budget.spend()
        self._part_left -= 1
        if self._part_left < 0:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
        if self._on_element is not None:
            self._on_element(tag.rpartition("}")[2], attrib)

    def end(self, tag: str) -> None:
        if self._on_end is not None:
            self._on_end(tag.rpartition("}")[2])

    def data(self, data: str) -> None:
        pass

    def comment(self, text: str) -> None:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")

    def pi(self, target: str, data: str | None) -> None:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")

    def close(self) -> None:
        pass


def _is_wide_encoding(head: bytes) -> bool:
    """UTF-16 і UTF-32 (з BOM чи без) мають NUL серед перших байтів: офісні програми пишуть UTF-8.

    Сам парсер відрізняє UTF-16 за BOM або `\\0<` і ігнорує примусове кодування, тож перевірка потрібна окремо.
    """
    return b"\x00" in head[:4] or head[:2] in (b"\xff\xfe", b"\xfe\xff")


def _open_failed() -> ScheduleParseError:
    return ScheduleParseError("FILE_PARSE_FAILED", reason="FILE_OPEN_FAILED")


def resolve_target(base_part: str, target: str) -> str:
    """Шлях частини за `Target` зв'язку: абсолютний (`/xl/…`) або відносно теки частини-власника."""
    if target.startswith("/"):
        return posixpath.normpath(target[1:])
    return posixpath.normpath(posixpath.join(posixpath.dirname(base_part), target))


def read_small_part(archive: zipfile.ZipFile, name: str, limit: int = 1024 * 1024) -> bytes:
    """Службова частина (зв'язки, типи вмісту) для правил формату: читається цілком, але не понад `limit`."""
    try:
        with archive.open(name) as member:
            data = member.read(limit + 1)
    except KeyError:
        raise _open_failed() from None
    if len(data) > limit:
        raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
    return data


def check_package(
    content: bytes,
    main_part: str,
    *,
    inspect: Inspect | None = None,
    on_part: OnPart | None = None,
    on_element: OnElement | None = None,
    on_end: OnEnd | None = None,
) -> None:
    """Перевіряє ZIP-контейнер і розбирає кожну XML-частину потоково.

    `main_part` — обов'язкова частина формату (`xl/workbook.xml`); її відсутність — `UNSUPPORTED_FILE_FORMAT`.
    `inspect(archive)` читає службові частини й повертає `PackageRules`. `on_part(name)` викликається перед кожною
    XML-частиною, `on_element(localname, attrib)` — для кожного елемента, `on_end(localname)` — після нього. Правила
    формату можуть кидати `ScheduleParseError`. Тип частини визначається за іменем, а не за вмістом.
    """
    if not content.startswith(b"PK"):
        raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
    try:
        archive = zipfile.ZipFile(io.BytesIO(content))
    except CONTAINER_ERRORS as exc:
        raise _open_failed() from exc
    with archive:
        if main_part not in archive.namelist():
            raise ScheduleParseError("UNSUPPORTED_FILE_FORMAT")
        infos = archive.infolist()
        if sum(info.file_size for info in infos) > MAX_UNPACKED_BYTES:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
        try:
            rules = inspect(archive) if inspect is not None else PackageRules()
            _scan_parts(archive, infos, rules, on_part, on_element, on_end)
        except (DefusedXmlException, ParseError) as exc:  # DefusedXmlException — ValueError: ловиться раніше за нього
            raise _xml_error(exc) from exc
        except CONTAINER_ERRORS as exc:
            raise _open_failed() from exc


def _xml_error(exc: Exception) -> ScheduleParseError:
    if isinstance(exc, DefusedXmlException):
        return ScheduleParseError("FILE_PARSE_FAILED", reason="XML_ENTITIES")
    return _open_failed()


def _scan_parts(
    archive: zipfile.ZipFile,
    infos: list[zipfile.ZipInfo],
    rules: PackageRules,
    on_part: OnPart | None,
    on_element: OnElement | None,
    on_end: OnEnd | None,
) -> None:
    total = 0
    budget = _ElementBudget()
    for info in infos:
        if info.is_dir():
            continue
        name = info.filename
        lower = name.lower()
        is_xml = lower.endswith(_XML_EXTENSIONS)
        if name in rules.xml_parts:
            if not lower.endswith(".xml"):
                raise _open_failed()
            is_xml = True
        elif not is_xml and not lower.endswith(_BINARY_EXTENSIONS):
            raise _open_failed()  # невідомий тип частини: його не можна ні розібрати, ні вважати безпечним
        parser: Any = None
        part_bytes = 0
        first_chunk = True
        if is_xml:
            if on_part is not None:
                on_part(name)
            limit = MAX_ELEMENTS_PER_LARGE_PART if name in rules.large_parts else MAX_ELEMENTS_PER_PART
            parser = XMLParser(
                target=_XmlTarget(on_element, on_end, budget, limit),
                # Однобайтове кодування з не-ASCII текстом не розбереться; UTF-16/32 відсікає перевірка вище.
                encoding="utf-8",
                forbid_dtd=True,
                forbid_entities=True,
            )
        with archive.open(info) as member:
            while chunk := member.read(_CHUNK_BYTES):
                total += len(chunk)  # заявлений розмір у заголовку архіву може не збігатися з реальним
                if total > MAX_UNPACKED_BYTES:
                    raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED")
                if parser is not None:
                    if first_chunk and _is_wide_encoding(chunk):
                        raise _open_failed()
                    first_chunk = False
                    part_bytes += len(chunk)
                    if part_bytes > MAX_XML_PART_BYTES:
                        raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="SHEET_TOO_LARGE")
                    parser.feed(chunk)
        if parser is not None:
            parser.close()
