"""Перевірка контейнера OOXML і ліміти аркуша XLSX: правки за ШІ-рев'ю PR #137 (Б1–Б3, В3; Епік 4, 4.1).

Повторне рев'ю PR #137 (блокери 1–3) додало: тип частини за вмістом і розширенням, а не за початком; ліміти на всю
книгу, а не на аркуш; обмеження розміру частини, коментарі й інструкції обробки.

Окремий файл від зафіксованих `test_parser_schedule_xlsx.py` і `test_parser_schedule_xlsx_hardening.py`. БД не
потрібна. Кожен «небезпечний» файл малий: без перевірки контейнера `openpyxl` створював би сотні тисяч об'єктів.
Ліміти часу щедрі, щоб тести не були нестабільними на повільному CI; різниця з незахищеним парсером — на порядок.
"""

import io
import time
import zipfile
from collections.abc import Callable

import pytest
from conftest import fixture_bytes
from openpyxl.reader.excel import load_workbook
from test_parser_schedule_xlsx import build_xlsx, parse_one, row
from test_parser_schedule_xlsx_hardening import rejected, with_merge_ref

from app.parsers import schedule_common, schedule_ooxml_container
from app.parsers.schedule_common import ScheduleParseError
from app.parsers.schedule_ooxml_container import (
    MAX_ELEMENTS_PER_LARGE_PART,
    MAX_ELEMENTS_PER_PART,
    MAX_XML_PART_BYTES,
    MAX_XML_PART_BYTES_OTHER,
    MAX_XML_TOTAL_BYTES,
    MAX_ZIP_ENTRIES,
)
from app.parsers.schedule_xlsx import (
    MAX_BOOK_CELLS,
    MAX_GRID_CELLS,
    MAX_SHEET_COLUMNS,
    MAX_SHEET_ROWS,
    MAX_SHEETS,
    parse_schedule_xlsx,
)

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
SHEET = "xl/worksheets/sheet1.xml"


def rewrite(
    content: bytes,
    changes: dict[str, Callable[[bytes], bytes]] | None = None,
    rename: dict[str, str] | None = None,
) -> bytes:
    """Копія книги: `changes` змінює вміст частин, `rename` перейменовує частини й виправляє посилання на них."""
    changes = changes or {}
    rename = rename or {}
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename in changes:
                data = changes[item.filename](data)
            if item.filename.endswith((".rels", "[Content_Types].xml")):
                for old, new in rename.items():
                    data = data.replace(old.encode(), new.encode())
            dst.writestr(rename.get(item.filename, item.filename), data)
    return out.getvalue()


@pytest.fixture
def workbook_is_never_loaded(monkeypatch):
    """Контракт перевірки контейнера: небезпечний файл відхиляється ДО того, як `openpyxl` створить об'єкти клітинок.

    Час тут не критерій: на швидкій машині 600 000 об'єктів `openpyxl` створює за секунди, на CI — за десятки.
    """

    class WorkbookLoaded(BaseException):  # не Exception: `except Exception` у парсері не має її поглинути
        pass

    def forbidden(*args, **kwargs):
        raise WorkbookLoaded("книгу відкрито до перевірки контейнера")

    monkeypatch.setattr("app.parsers.schedule_xlsx.openpyxl.load_workbook", forbidden)


def huge_merge_book() -> bytes:
    base = build_xlsx([row(), row(day=None, group="2")], merge_days=[(11, 12)])
    return with_merge_ref(base, "A11:A600000")


# ---------------------------------------------------------------------------------------------------------------
# Б1. Регулярний вираз по сирих байтах: XML-коментар із тисячами незакритих тегів
# ---------------------------------------------------------------------------------------------------------------


def test_comment_full_of_unclosed_merge_tags_is_rejected_quickly():
    """`<mergeCell ` без `>` 8000 разів у коментарі тримав парсер 14 с (квадратичне зростання).

    Коментарі в OOXML-частинах не потрібні, тож відхиляються: так само, як інструкції обробки.
    """
    trap = b"<!--" + b"<mergeCell " * 8000 + b"-->"
    content = rewrite(build_xlsx([row()]), {SHEET: lambda data: data.replace(b"<sheetData>", trap + b"<sheetData>")})
    started = time.monotonic()
    assert rejected(content) == "FILE_PARSE_FAILED"
    assert time.monotonic() - started < 2.0


def test_processing_instruction_inside_a_part_is_rejected(workbook_is_never_loaded):
    content = rewrite(build_xlsx([row()]), {SHEET: lambda d: d.replace(b"<sheetData>", b"<?pi x?><sheetData>")})
    assert rejected(content) == "FILE_PARSE_FAILED"


# ---------------------------------------------------------------------------------------------------------------
# Б2. Обходи перевірки об'єднань: той самий діапазон, але аркуш «не там», в іншому кодуванні чи з іншим префіксом
# ---------------------------------------------------------------------------------------------------------------


def test_huge_merge_is_rejected_in_a_sheet_stored_under_a_nonstandard_path(workbook_is_never_loaded):
    content = rewrite(huge_merge_book(), rename={SHEET: "xl/other/s.xml"})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_huge_merge_is_rejected_in_a_sheet_part_with_a_binary_extension(workbook_is_never_loaded):
    """Ліміти діють на кожну XML-подібну частину, а не лише на ту, що має розширення `.xml`."""
    content = rewrite(huge_merge_book(), rename={SHEET: "xl/worksheets/sheet1.bin"})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


@pytest.mark.parametrize("padding", [5000, 200_000])
def test_sheet_part_padded_with_whitespace_is_still_checked(padding, workbook_is_never_loaded):
    """Пробіли перед вмістом (понад 4096 байтів і понад розмір чанка) не ховають аркуш `.bin` від перевірки."""
    content = rewrite(huge_merge_book(), {SHEET: lambda d: b" " * padding + d}, rename={SHEET: "xl/worksheets/s.bin"})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_huge_merge_is_rejected_when_the_tag_prefix_contains_a_hyphen(workbook_is_never_loaded):
    def with_prefix(data: bytes) -> bytes:
        return data.replace(b"<mergeCell ", f'<m-x:mergeCell xmlns:m-x="{MAIN_NS}" '.encode())

    content = rewrite(huge_merge_book(), {SHEET: with_prefix})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_sheet_in_utf16_is_rejected(workbook_is_never_loaded):
    """Excel пише UTF-8; інше кодування — спосіб сховати вміст від перевірок по байтах."""

    def to_utf16(data: bytes) -> bytes:
        text = data.decode("utf-8").replace('encoding="UTF-8"', 'encoding="UTF-16"')
        return text.encode("utf-16")

    content = rewrite(huge_merge_book(), {SHEET: to_utf16})
    assert rejected(content) == "FILE_PARSE_FAILED"


@pytest.mark.parametrize("name", [SHEET, "xl/worksheets/s.bin", "xl/worksheets/s.xml"])
def test_sheet_in_utf16_be_without_bom_is_rejected(name, workbook_is_never_loaded):
    def to_utf16_be(data: bytes) -> bytes:
        return data.decode("utf-8").replace('encoding="UTF-8"', 'encoding="UTF-16BE"').encode("utf-16-be")

    rename = {} if name == SHEET else {SHEET: name}
    assert rejected(rewrite(huge_merge_book(), {SHEET: to_utf16_be}, rename=rename)) == "FILE_PARSE_FAILED"


def test_sheet_in_utf32_without_bom_is_rejected(workbook_is_never_loaded):
    """Кодування, відмінні від UTF-8, відхиляються: частина розбирається лише як UTF-8."""
    to_utf32 = lambda d: d.decode("utf-8").replace('encoding="UTF-8"', 'encoding="UTF-32LE"').encode("utf-32-le")  # noqa: E731
    assert rejected(rewrite(huge_merge_book(), {SHEET: to_utf32})) == "FILE_PARSE_FAILED"


@pytest.mark.parametrize("part", [SHEET, "docProps/core.xml", "[Content_Types].xml"])
def test_xml_entities_after_a_long_prolog_are_rejected(part, workbook_is_never_loaded):
    """DOCTYPE після понад 64 КіБ пробілів: перевірка не може обмежуватися початком частини."""

    def with_entities(data: bytes) -> bytes:
        declaration_end = data.index(b"?>") + 2 if data.startswith(b"<?xml") else 0
        trap = b" " * 70_000 + b'<!DOCTYPE r [<!ENTITY a "b">]>'
        return data[:declaration_end] + trap + data[declaration_end:]

    content = rewrite(build_xlsx([row()]), {part: with_entities})
    assert rejected(content) == "FILE_PARSE_FAILED"


# ---------------------------------------------------------------------------------------------------------------
# Б3. Щільний аркуш у межах колишніх лімітів і нові ліміти, що перевіряються до відкриття книги
# ---------------------------------------------------------------------------------------------------------------


def column_letters(number: int) -> str:
    """Номер колонки з 1 → літери (до двох): 1 → A, 27 → AA."""
    return chr(ord("A") + number - 1) if number <= 26 else "A" + chr(ord("A") + number - 27)


def dense_sheet(rows: int, columns: int) -> Callable[[bytes], bytes]:
    letters = [column_letters(number) for number in range(1, columns + 1)]

    def build(data: bytes) -> bytes:
        """Додає щільні рядки під таблицею (з 100-го), не чіпаючи шапку й заголовок."""
        body = "".join(
            f'<row r="{number}">' + "".join(f'<c r="{letter}{number}"><v>1</v></c>' for letter in letters) + "</row>"
            for number in range(100, 100 + rows)
        )
        end = data.index(b"</sheetData>")
        return data[:end] + body.encode() + data[end:]

    return build


def test_limits_are_below_the_values_that_cost_tens_of_seconds():
    assert MAX_SHEET_ROWS <= 10_000
    assert MAX_SHEET_COLUMNS <= 30


def test_dense_sheet_over_the_cell_limit_is_rejected_before_the_workbook_is_loaded(workbook_is_never_loaded):
    rows = MAX_BOOK_CELLS // MAX_SHEET_COLUMNS + 1
    assert rows + 100 <= MAX_SHEET_ROWS, "тест має упиратися саме в ліміт клітинок"
    content = rewrite(build_xlsx([row()]), {SHEET: dense_sheet(rows, MAX_SHEET_COLUMNS)})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_dense_sheet_within_the_cell_limit_is_accepted():
    rows = MAX_BOOK_CELLS // MAX_SHEET_COLUMNS - 10
    content = rewrite(build_xlsx([row()]), {SHEET: dense_sheet(rows, MAX_SHEET_COLUMNS)})
    parse_schedule_xlsx(content)  # не кидає ScheduleParseError (рядки без шаблону — прогалини, не збій)


def test_cell_in_the_last_allowed_row_and_column_is_accepted():
    parse_schedule_xlsx(build_xlsx([row()], extra={f"A{MAX_SHEET_ROWS}": "x"}))
    parse_schedule_xlsx(build_xlsx([row()], extra={f"{column_letters(MAX_SHEET_COLUMNS)}12": "x"}))


def test_cell_one_row_below_the_limit_is_rejected_before_the_workbook_is_loaded(workbook_is_never_loaded):
    assert rejected(build_xlsx([row()], extra={f"A{MAX_SHEET_ROWS + 1}": "x"})) == "IMPORT_LIMIT_EXCEEDED"


def test_cell_one_column_right_of_the_limit_is_rejected_before_the_workbook_is_loaded(workbook_is_never_loaded):
    assert rejected(build_xlsx([row()], extra={f"{column_letters(MAX_SHEET_COLUMNS + 1)}12": "x"})) == (
        "IMPORT_LIMIT_EXCEEDED"
    )


def test_too_many_lesson_records_is_rejected_not_truncated(monkeypatch):
    """Межа записів занять діє на файл; перевищення не обрізається мовчки (overview.md §8)."""
    monkeypatch.setattr(schedule_common, "MAX_LESSON_RECORDS", 3)
    rows = [row(time=f"{hour}:00-{hour}:50", group=str(hour)) for hour in range(8, 13)]
    assert rejected(build_xlsx(rows)) == "IMPORT_LIMIT_EXCEEDED"
    parse_schedule_xlsx(build_xlsx(rows[:3]))


# ---------------------------------------------------------------------------------------------------------------
# Слабкий тест рев'ю: клітинка ≤ 500 знаків проходить квадратичний шлях `split_course_teacher`
# ---------------------------------------------------------------------------------------------------------------


def test_course_cell_just_under_the_split_limit_is_processed_quickly():
    cell = "а. " * 166  # 498 знаків: розбиття на курс і викладача виконується
    started = time.monotonic()
    payload, _ = parse_one(course=cell)
    assert time.monotonic() - started < 2.0
    assert len(payload["courses"]) == 1


# ---------------------------------------------------------------------------------------------------------------
# В3. Тире зі Word у часі й тижнях
# ---------------------------------------------------------------------------------------------------------------

DASHES = ["‐", "‑", "‒", "–", "—", "―", "−", "﹣", "－"]


@pytest.mark.parametrize("dash", DASHES)
def test_any_dash_between_times_is_recognised(dash):
    payload, warnings = parse_one(time=f"8:30{dash}9:50")
    assert (payload["lessons"][0]["startTime"], payload["lessons"][0]["endTime"]) == ("08:30", "09:50")
    assert not [w for w in warnings if w["code"] == "MISSING_FIELD"]


@pytest.mark.parametrize("dash", DASHES)
def test_any_dash_in_a_week_range_is_recognised(dash):
    payload, warnings = parse_one(weeks=f"2{dash}11")
    assert payload["lessons"][0]["weeks"] == list(range(2, 12))
    assert not [w for w in warnings if w["code"] == "MISSING_FIELD"]


def test_ordinary_files_are_not_affected_by_the_container_check():
    payload, _ = parse_schedule_xlsx(build_xlsx([row(), row(day="Вівторок", group="2")]))
    assert len(payload["lessons"]) == 2
    with pytest.raises(ScheduleParseError):
        parse_schedule_xlsx(b"PK\x03\x04 not a zip")


# ---------------------------------------------------------------------------------------------------------------
# Повторне рев'ю, блокер 2: ліміти на всю книгу, а не на аркуш чи елемент
# ---------------------------------------------------------------------------------------------------------------

SHEET_NS = f'xmlns="{MAIN_NS}"'


def worksheet_xml(rows: int, columns: int) -> bytes:
    """Повний аркуш зі щільними клітинками з рядка 1."""
    letters = [column_letters(number) for number in range(1, columns + 1)]
    body = "".join(
        f'<row r="{number}">' + "".join(f'<c r="{letter}{number}"><v>1</v></c>' for letter in letters) + "</row>"
        for number in range(1, rows + 1)
    )
    head = f'<?xml version="1.0" encoding="UTF-8"?><worksheet {SHEET_NS}>'
    return f"{head}<sheetData>{body}</sheetData></worksheet>".encode()


def with_parts(content: bytes, parts: dict[str, bytes], content_type_overrides: str = "") -> bytes:
    """Копія книги з додатковими частинами; `content_type_overrides` — `<Override …/>` для `[Content_Types].xml`."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename == "[Content_Types].xml" and content_type_overrides:
                data = data.replace(b"</Types>", content_type_overrides.encode() + b"</Types>")
            dst.writestr(item, data)
        for name, data in parts.items():
            dst.writestr(name, data)
    return out.getvalue()


def test_cells_are_counted_over_the_whole_workbook_not_per_sheet(workbook_is_never_loaded):
    """9 аркушів по 96 000 клітинок: кожен у межах ліміту, а разом ~430 МБ і 19 с за вимірами рев'юерки."""
    per_sheet_rows = 3000
    cells = per_sheet_rows * 20
    assert cells < MAX_BOOK_CELLS < 2 * cells, "кожен аркуш окремо в межах, а два разом — ні"
    sheet = worksheet_xml(per_sheet_rows, 20)
    content = rewrite(
        fixture_bytes("schedule_sample.xlsx"),
        {"xl/worksheets/sheet2.xml": lambda _: sheet, "xl/worksheets/sheet3.xml": lambda _: sheet},
    )
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def workbook_with_sheets(count: int) -> bytes:
    # `openpyxl.reader.excel`, а не `openpyxl.load_workbook`: фікстура забороняє другий у тестах відхилення
    book = load_workbook(io.BytesIO(build_xlsx([row()])))
    for number in range(count - 1):
        book.create_sheet(f"Додатковий {number}")
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def test_number_of_sheets_is_limited(workbook_is_never_loaded):
    assert rejected(workbook_with_sheets(MAX_SHEETS + 1)) == "IMPORT_LIMIT_EXCEEDED"


def test_workbook_with_the_maximum_number_of_sheets_is_accepted():
    payload, _ = parse_schedule_xlsx(workbook_with_sheets(MAX_SHEETS))
    assert len(payload["lessons"]) == 1


def test_bloated_styles_part_is_rejected_before_the_workbook_is_loaded(workbook_is_never_loaded):
    """`styles.xml` на 40 КБ із 900 000 `<xf>` коштував 19 с і 800 МБ."""
    bloat = b'<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' * (MAX_ELEMENTS_PER_PART + 1)
    content = rewrite(build_xlsx([row()]), {"xl/styles.xml": lambda d: d.replace(b"</cellXfs>", bloat + b"</cellXfs>")})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_sheet_with_a_flood_of_empty_elements_is_rejected(workbook_is_never_loaded):
    flood = b"<foo/>" * (MAX_ELEMENTS_PER_LARGE_PART + 1)
    content = rewrite(build_xlsx([row()]), {SHEET: lambda d: d.replace(b"<sheetData>", b"<sheetData>" + flood)})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_flood_of_elements_below_the_limit_is_accepted():
    flood = b"<foo/>" * (MAX_ELEMENTS_PER_LARGE_PART // 2)
    content = rewrite(build_xlsx([row()]), {SHEET: lambda d: d.replace(b"<sheetData>", b"<sheetData>" + flood)})
    payload, _ = parse_schedule_xlsx(content)
    assert len(payload["lessons"]) == 1


def test_non_sheet_xml_part_over_its_smaller_size_limit_is_rejected(workbook_is_never_loaded):
    """Службові частини (стилі, тема) малі: для них ліміт розміру менший, ніж для аркуша."""
    padding = b" " * (MAX_XML_PART_BYTES_OTHER + 1)
    content = rewrite(
        build_xlsx([row()]), {"xl/styles.xml": lambda d: d.replace(b"</styleSheet>", padding + b"</styleSheet>")}
    )
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_xml_part_over_the_size_limit_is_rejected(workbook_is_never_loaded):
    """Довгий токен дає квадратичний час у старих версіях libexpat (2.5.0 і раніше), версія на сервері невідома."""
    padding = b" " * (MAX_XML_PART_BYTES + 1)
    content = rewrite(build_xlsx([row()]), {SHEET: lambda d: d.replace(b"<sheetData>", b"<sheetData>" + padding)})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


# ---------------------------------------------------------------------------------------------------------------
# Повторне рев'ю, блокер 1: який вміст вважається XML і які частини допустимі
# ---------------------------------------------------------------------------------------------------------------


def test_sheet_with_a_nonstandard_relationship_type_is_still_limited(workbook_is_never_loaded):
    """`openpyxl` читає аркуш за `<sheet r:id>` незалежно від `Type` зв'язку (третє рев'ю, Н-Б1)."""
    content = rewrite(
        huge_merge_book(),
        {"xl/_rels/workbook.xml.rels": lambda d: d.replace(b'relationships/worksheet"', b'relationships/foo"')},
    )
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_dot_dot_in_a_part_name_does_not_hide_a_sheet(workbook_is_never_loaded):
    """`openpyxl` відкриває запис за буквальним іменем `xl/foo/../worksheets/sheet1.xml` (третє рев'ю, Н-Б2)."""
    content = rewrite(huge_merge_book(), rename={SHEET: "xl/foo/../worksheets/sheet1.xml"})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def comments_part(count: int) -> bytes:
    body = b'<comment ref="A1"><text><t>x</t></text></comment>' * count
    return (
        f'<?xml version="1.0" encoding="UTF-8"?><comments xmlns="{MAIN_NS}"><commentList>'.encode()
        + body
        + b"</commentList></comments>"
    )


@pytest.mark.parametrize("name", ["xl/comments1.xml", "xl/comments1.bin", "xl/media/comments.dat", "xl/comments1"])
def test_oversized_xml_part_is_rejected_whatever_its_name_or_extension(name, workbook_is_never_loaded):
    """Коментарі аркуша в `comments1.bin` із 600 000 `<comment>` давали 15 с і 985 МБ (третє рев'ю, Н-Б3)."""
    content = with_parts(build_xlsx([row()]), {name: comments_part(MAX_ELEMENTS_PER_PART)})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_xml_entities_in_a_part_with_a_binary_extension_are_rejected(workbook_is_never_loaded):
    part = b'<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "b">]><r/>'
    assert rejected(with_parts(build_xlsx([row()]), {"xl/embeddings/data.bin": part})) == "FILE_PARSE_FAILED"


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("xl/media/image1.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 100),
        ("xl/media/image2.tif", b"II*\x00" + b"\x00" * 100),  # NUL серед перших байтів, але не UTF-16
        ("xl/media/image3.emf", b"\x01\x00\x00\x00" + b"\x00" * 100),
        ("xl/printerSettings/printerSettings1.bin", b"\x00\x01\x02" * 100),
        # Типи, яких немає в короткому переліку, але які Office пише: їх не відхиляємо за розширенням (Н-В2).
        ("xl/media/icon.svg", b'<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><g/></svg>'),
        ("xl/media/image4.webp", b"RIFF\x00\x00\x00\x00WEBP"),
        ("xl/media/image5.wdp", b"II\xbc\x01"),
        ("xl/fonts/font1.odttf", b"\x13\x37" * 200),
        ("xl/embeddings/nested.xlsx", b"PK\x03\x04" + b"\x00" * 50),
        ("xl/media/doc.pdf", b"%PDF-1.4\n"),
        ("xl/media/video.mp4", b"\x00\x00\x00\x18ftypmp42"),
        # VML зі старих коментарів Excel не є коректним XML (`<br>` без закриття): його не розбираємо суворо.
        ("xl/drawings/vmlDrawing1.vml", b"<xml><v:shape><br></v:shape></xml>"),
    ],
)
def test_ordinary_office_parts_are_accepted(name, data):
    payload, _ = parse_schedule_xlsx(with_parts(build_xlsx([row()]), {name: data}))
    assert len(payload["lessons"]) == 1


def test_core_properties_in_a_psmdcp_part_are_accepted():
    """Типово для файлів із `System.IO.Packaging`/EPPlus: частина `.psmdcp` із Override `core-properties+xml` (Н-В2)."""
    name = "package/services/metadata/core-properties/abc.psmdcp"
    data = b'<?xml version="1.0"?><coreProperties xmlns="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"/>'
    override = (
        f'<Override PartName="/{name}" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    )
    payload, _ = parse_schedule_xlsx(with_parts(build_xlsx([row()]), {name: data}, override))
    assert len(payload["lessons"]) == 1


# ---------------------------------------------------------------------------------------------------------------
# Повторне рев'ю, дрібниця 2: порожні відформатовані клітинки не є даними
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("ref", ["AF12", "A9999999", "XFD1048576"])
def test_empty_formatted_cell_outside_the_sheet_limits_is_not_an_error(ref):
    """Відформатований діапазон ширше за 30 колонок не має відхиляти файл: ліміт стосується клітинок зі значенням."""
    empty = f'<c r="{ref}" s="0"/>'.encode()
    content = rewrite(
        build_xlsx([row()]),
        {SHEET: lambda d: d.replace(b"</sheetData>", b'<row r="999">' + empty + b"</row></sheetData>")},
    )
    payload, _ = parse_schedule_xlsx(content)
    assert len(payload["lessons"]) == 1


# ---------------------------------------------------------------------------------------------------------------
# Третє рев'ю: порожні відформатовані клітинки матеріалізуються в `iter_rows`, загальні бюджети
# ---------------------------------------------------------------------------------------------------------------


def sheet_with_one_empty_cell(ref: str) -> bytes:
    head = f'<?xml version="1.0" encoding="UTF-8"?><worksheet {SHEET_NS}>'
    return f'{head}<sheetData><row r="1"><c r="{ref}" s="0"/></row></sheetData></worksheet>'.encode()


def test_many_sheets_with_one_far_empty_cell_each_are_rejected_before_the_workbook_is_loaded(workbook_is_never_loaded):
    """20 аркушів по одній порожній клітинці `AD10000`: `iter_rows` створив би 6 млн об'єктів (18 с, 1,2 ГБ, Н-Б4)."""
    assert 2 * MAX_SHEET_ROWS * MAX_SHEET_COLUMNS > MAX_GRID_CELLS
    sheet = sheet_with_one_empty_cell(f"{column_letters(MAX_SHEET_COLUMNS)}{MAX_SHEET_ROWS}")
    changes = {f"xl/worksheets/sheet{n}.xml": (lambda _data: sheet) for n in range(1, MAX_SHEETS + 1)}
    assert rejected(rewrite(workbook_with_sheets(MAX_SHEETS), changes)) == "IMPORT_LIMIT_EXCEEDED"


def test_one_sheet_with_a_far_empty_cell_is_accepted_and_its_grid_is_bounded():
    far = f"{column_letters(MAX_SHEET_COLUMNS)}{MAX_SHEET_ROWS}"
    content = rewrite(
        build_xlsx([row()]),
        {
            SHEET: lambda d: d.replace(
                b"</sheetData>", f'<row r="{MAX_SHEET_ROWS}"><c r="{far}" s="0"/></row></sheetData>'.encode()
            )
        },
    )
    started = time.monotonic()
    payload, _ = parse_schedule_xlsx(content)
    assert len(payload["lessons"]) == 1
    assert time.monotonic() - started < 10.0


def test_total_xml_size_of_the_workbook_is_limited(workbook_is_never_loaded):
    """Кілька великих частин під ліміт кожної разом дають понад 9 с у старих версіях libexpat (Н-В1)."""
    padding = b" " * (MAX_XML_PART_BYTES - 1000)
    parts = {
        f"xl/worksheets/extra{n}.xml": f'<?xml version="1.0"?><worksheet {SHEET_NS}><sheetData>'.encode()
        + padding
        + b"</sheetData></worksheet>"
        for n in range(MAX_XML_TOTAL_BYTES // len(padding) + 1)
    }
    assert rejected(with_parts(build_xlsx([row()]), parts)) == "IMPORT_LIMIT_EXCEEDED"


def test_number_of_zip_entries_is_limited(workbook_is_never_loaded):
    parts = {f"xl/media/f{n}.bin": b"x" for n in range(MAX_ZIP_ENTRIES + 1)}
    assert rejected(with_parts(build_xlsx([row()]), parts)) == "IMPORT_LIMIT_EXCEEDED"


def test_scan_has_a_wall_clock_budget(monkeypatch, workbook_is_never_loaded):
    """Страхівка від повільного парсера на сервері з іншою libexpat: перевірка не триває довше за бюджет."""
    monkeypatch.setattr(schedule_ooxml_container, "MAX_SCAN_SECONDS", -1.0)
    assert rejected(build_xlsx([row()])) == "IMPORT_LIMIT_EXCEEDED"


def test_sheet_data_under_another_root_element_is_counted_like_a_sheet(workbook_is_never_loaded):
    """`openpyxl` шукає `sheetData`, а не корінь `worksheet`: частина з іншим коренем не оминає ні сітку, ні кількість
    аркушів (власна перевірка після третього рев'ю)."""
    far = sheet_with_one_empty_cell(f"{column_letters(MAX_SHEET_COLUMNS)}{MAX_SHEET_ROWS}").replace(
        b"worksheet", b"foo"
    )
    parts = {f"xl/decoy{n}.xml": far for n in range(MAX_SHEETS)}
    assert rejected(with_parts(build_xlsx([row()]), parts)) == "IMPORT_LIMIT_EXCEEDED"


# ---------------------------------------------------------------------------------------------------------------
# Четверте рев'ю, Б-1: ліміт сітки не залежить від граматики адреси клітинки
# ---------------------------------------------------------------------------------------------------------------


def twenty_sheets_with(sheet: bytes) -> bytes:
    changes = {f"xl/worksheets/sheet{n}.xml": (lambda _data: sheet) for n in range(1, MAX_SHEETS + 1)}
    return rewrite(workbook_with_sheets(MAX_SHEETS), changes)


def sheet_without_cell_addresses() -> bytes:
    """Рядок 10 000 із 30 клітинок без `r`: позицію `openpyxl` визначає сам (рядок із `<row r>`, колонки підряд)."""
    head = f'<?xml version="1.0" encoding="UTF-8"?><worksheet {SHEET_NS}>'
    cells = '<c s="0"/>' * MAX_SHEET_COLUMNS
    return f'{head}<sheetData><row r="{MAX_SHEET_ROWS}">{cells}</row></sheetData></worksheet>'.encode()


@pytest.mark.parametrize(
    "ref",
    [
        pytest.param("ad10000", id="нижній регістр"),
        pytest.param("Ad10000", id="змішаний регістр"),
        pytest.param("AD0000000000010000", id="понад 9 цифр з нулями"),
        pytest.param("AD" + "0" * 30 + "10000", id="довга адреса"),
    ],
)
def test_far_empty_cell_is_counted_in_the_grid_whatever_the_address_spelling(ref):
    """`openpyxl` читає адресу без урахування регістру й без верхньої межі цифр; сітку він матеріалізує так само
    (20 аркушів, 11–15 с і 1257 МБ за вимірами рев'юерки). Перевірка спирається на дані самої бібліотеки."""
    assert rejected(twenty_sheets_with(sheet_with_one_empty_cell(ref))) == "IMPORT_LIMIT_EXCEEDED"


def test_cells_without_addresses_are_counted_in_the_grid():
    assert rejected(twenty_sheets_with(sheet_without_cell_addresses())) == "IMPORT_LIMIT_EXCEEDED"


@pytest.mark.parametrize("ref", ["ae12", "AD10001", "ad10001", "A" + "0" * 12 + "10001"])
def test_lowercase_or_padded_address_of_a_valued_cell_outside_the_limits_is_rejected_not_dropped(ref):
    """Значення поза межами не губиться мовчки через інший запис адреси."""
    head = f'<?xml version="1.0" encoding="UTF-8"?><worksheet {SHEET_NS}>'
    sheet = f'{head}<sheetData><row r="1"><c r="{ref}"><v>1</v></c></row></sheetData></worksheet>'.encode()
    assert rejected(rewrite(build_xlsx([row()]), {SHEET: lambda _data: sheet})) == "IMPORT_LIMIT_EXCEEDED"


def test_large_roots_are_a_parameter_of_the_container_check():
    """DOCX у 4.7 має корінь `document`: його частині потрібен той самий більший ліміт, що аркушу XLSX."""
    body = b"<w:p/>" * (MAX_ELEMENTS_PER_PART + 1)
    part = b'<?xml version="1.0"?><document xmlns:w="urn:w">' + body + b"</document>"
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("word/document.xml", part)
    content = out.getvalue()
    with pytest.raises(ScheduleParseError) as small:
        schedule_ooxml_container.check_package(content, "word/document.xml")
    assert small.value.code == "IMPORT_LIMIT_EXCEEDED"
    schedule_ooxml_container.check_package(content, "word/document.xml", large_roots=frozenset({"document"}))
