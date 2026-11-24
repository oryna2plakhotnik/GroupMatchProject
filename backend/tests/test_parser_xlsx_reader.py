"""Власний читач XLSX замість `openpyxl` (Епік 4, 4.1; рішення за п'ятим ШІ-рев'ю PR #137, варіант 3).

Чому читач власний. Перевірка бачить кожну частину файлу один раз, а `openpyxl` читає її за кожним посиланням:
діапазон гіперпосилання створює клітинку на кожну позицію, багато `<sheet>` чи rels на одну частину розбирають її
щоразу, одна картинка на 40 МБ нулів відкривається на кожне посилання. Кожне виправлення закривало один вектор,
а клас лишався відкритим (п'ять ітерацій рев'ю). Нам потрібні лише значення клітинок, спільні рядки, діапазони
об'єднання й порядок аркушів, тож читач бере саме їх, кожну частину читає не більше одного разу, а все інше
(гіперпосилання, коментарі, малюнки, зведені таблиці, стилі, зовнішні посилання) не відкриває зовсім.

Контракти цього файлу:
- `iter_sheets` дає ті самі значення, що й `openpyxl` (`data_only=True`) для звичайних книг; відомі відмінності
  записано в тестах (числова дата — порядковий номер, а не `datetime`);
- читач не викликає `openpyxl`, а `ZipFile.open` викликається лише для потрібних частин;
- усі межі перевіряються під час єдиного проходу, до побудови великих структур.

Окремий файл від зафіксованих `test_parser_schedule_xlsx.py` і `test_parser_schedule_xlsx_hardening.py`. БД не потрібна.
"""

import io
import random
import time
import zipfile
from collections.abc import Callable
from xml.sax.saxutils import escape

import pytest
from conftest import fixture_bytes
from openpyxl import Workbook
from openpyxl.reader.excel import load_workbook
from test_parser_schedule_xlsx import build_xlsx, parse_one, row
from test_parser_schedule_xlsx_hardening import rejected, with_merge_ref

from app.parsers import schedule_common, schedule_ooxml_container, schedule_xlsx
from app.parsers.schedule_common import ScheduleParseError
from app.parsers.schedule_ooxml_container import (
    MAX_ELEMENTS_PER_LARGE_PART,
    MAX_XML_PART_BYTES,
    MAX_XML_PART_BYTES_OTHER,
    MAX_XML_TOTAL_BYTES,
    MAX_ZIP_ENTRIES,
)
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from app.parsers.schedule_xlsx_reader import (
    MAX_BOOK_CELLS,
    MAX_BOOK_TEXT_CHARS,
    MAX_CELL_TEXT_CHARS,
    MAX_MERGED_CELLS,
    MAX_SHEET_COLUMNS,
    MAX_SHEET_ROWS,
    MAX_SHEETS,
    iter_sheets,
)

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
SHEET = "xl/worksheets/sheet1.xml"
WORKBOOK = "xl/workbook.xml"
WORKBOOK_RELS = "xl/_rels/workbook.xml.rels"
SHARED = "xl/sharedStrings.xml"
TIME_LIMIT = 2.0


# ---------------------------------------------------------------------------------------------------------------
# Допоміжне: збирання файлів без `openpyxl`, копіювання з правками, спостереження за відкритими частинами
# ---------------------------------------------------------------------------------------------------------------


def sheet_xml(rows_xml: str = "", tail: str = "") -> bytes:
    head = f'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="{MAIN_NS}">'
    return f"{head}<sheetData>{rows_xml}</sheetData>{tail}</worksheet>".encode()


def inline(ref: str, text: str) -> str:
    return f'<c r="{ref}" t="inlineStr"><is><t>{escape(text)}</t></is></c>'


def package(
    sheets: list[bytes],
    *,
    shared: bytes | None = None,
    entries: str | None = None,
    rels: str | None = None,
    parts: dict[str, bytes] | None = None,
) -> bytes:
    """Мінімальна книга: `workbook.xml`, зв'язки, аркуші (за потреби — `sharedStrings`) і додаткові частини."""
    if entries is None:
        entries = "".join(f'<sheet name="S{n}" sheetId="{n}" r:id="rId{n}"/>' for n in range(1, len(sheets) + 1))
    workbook = f'<workbook xmlns="{MAIN_NS}" xmlns:r="{REL_NS}"><sheets>{entries}</sheets></workbook>'
    if rels is None:
        kind = f"{REL_NS}/worksheet"
        rels = "".join(
            f'<Relationship Id="rId{n}" Type="{kind}" Target="worksheets/sheet{n}.xml"/>'
            for n in range(1, len(sheets) + 1)
        )
        if shared is not None:
            rels += f'<Relationship Id="rId99" Type="{REL_NS}/sharedStrings" Target="sharedStrings.xml"/>'
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(WORKBOOK, workbook)
        archive.writestr(WORKBOOK_RELS, f'<Relationships xmlns="{PKG_REL_NS}">{rels}</Relationships>')
        for number, data in enumerate(sheets, start=1):
            archive.writestr(f"xl/worksheets/sheet{number}.xml", data)
        if shared is not None:
            archive.writestr(SHARED, shared)
        for name, data in (parts or {}).items():
            archive.writestr(name, data)
    return out.getvalue()


def shared_strings(*items: str) -> bytes:
    return f'<?xml version="1.0" encoding="UTF-8"?><sst xmlns="{MAIN_NS}">{"".join(items)}</sst>'.encode()


def grid_of(content: bytes, index: int = 0):
    return list(iter_sheets(content))[index].grid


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


def with_parts(content: bytes, parts: dict[str, bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            dst.writestr(item, src.read(item.filename))
        for name, data in parts.items():
            dst.writestr(name, data)
    return out.getvalue()


def rejected_iter(content: bytes) -> tuple[str, str | None]:
    """Код і причина відхилення при читанні всіх аркушів; час обмежено, щоб відхилення було швидким."""
    started = time.monotonic()
    with pytest.raises(ScheduleParseError) as exc:
        list(iter_sheets(content))
    assert time.monotonic() - started < 5.0, "межа має спрацювати до побудови великих структур"
    return exc.value.code, exc.value.reason


@pytest.fixture
def opened_parts(monkeypatch) -> list[str]:
    """Імена частин, які відкривали в ZIP. Читач має відкривати лише потрібні."""
    names: list[str] = []
    original = zipfile.ZipFile.open

    def spy(self, name, *args, **kwargs):
        names.append(name.filename if isinstance(name, zipfile.ZipInfo) else name)
        return original(self, name, *args, **kwargs)

    monkeypatch.setattr(zipfile.ZipFile, "open", spy)
    return names


@pytest.fixture
def openpyxl_is_never_used(monkeypatch):
    """Парсер не викликає `openpyxl`: вся перевірка й читання — один власний прохід."""

    class OpenpyxlUsed(BaseException):  # не Exception: `except Exception` у парсері не має її поглинути
        pass

    def forbidden(*args, **kwargs):
        raise OpenpyxlUsed("парсер звернувся до openpyxl")

    monkeypatch.setattr("openpyxl.load_workbook", forbidden)
    monkeypatch.setattr("openpyxl.reader.excel.load_workbook", forbidden)


# ---------------------------------------------------------------------------------------------------------------
# Паритет з `openpyxl` для звичайних книг
# ---------------------------------------------------------------------------------------------------------------


def trimmed_openpyxl_grid(content: bytes) -> list[list]:
    sheet = load_workbook(io.BytesIO(content), data_only=True).worksheets[0]
    rows = [list(values) for values in sheet.iter_rows(values_only=True)]
    width = max((index + 1 for values in rows for index, value in enumerate(values) if value is not None), default=0)
    while rows and all(value is None for value in rows[-1]):
        rows.pop()
    return [values[:width] + [None] * (width - len(values)) for values in rows]


@pytest.mark.parametrize("seed", range(25))
def test_grid_matches_openpyxl_for_ordinary_values(seed):
    rnd = random.Random(seed)
    book = Workbook()
    sheet = book.active
    pool = ["Алгебра", "1гр.", "8:30-9:50", "2-11", "  пробіли  ", "", 7, 0, -3, 2.5, 1e-7, 123456789012, True, False]
    for _ in range(rnd.randint(1, 60)):
        sheet.cell(rnd.randint(1, 40), rnd.randint(1, 12), rnd.choice(pool))
    buffer = io.BytesIO()
    book.save(buffer)
    content = buffer.getvalue()
    assert grid_of(content) == trimmed_openpyxl_grid(content)


def test_reference_fixtures_give_the_same_cells_as_openpyxl():
    for name in ("schedule_sample.xlsx", "schedule_autumn.xlsx", "schedule_lab.xlsx", "schedule_summer.xlsx"):
        content = fixture_bytes(name)
        assert grid_of(content) == trimmed_openpyxl_grid(content), name


# ---------------------------------------------------------------------------------------------------------------
# Типи значень
# ---------------------------------------------------------------------------------------------------------------


def cell(ref: str, kind: str | None, body: str, style: str = "") -> str:
    attrs = f' t="{kind}"' if kind else ""
    return f'<c r="{ref}"{attrs}{style}>{body}</c>'


def test_shared_strings_plain_rich_and_phonetic_text():
    shared = shared_strings(
        "<si><t>просто</t></si>",
        "<si><r><t>жир</t></r><r><rPr><b/></rPr><t>ний</t></r></si>",
        "<si><t>основа</t><rPh sb='0' eb='1'><t>ФОНЕТИКА</t></rPh></si>",
        '<si><t xml:space="preserve"> пробіли </t></si>',
    )
    cells_by_row = "".join(f'<row r="{n}">{cell(f"A{n}", "s", f"<v>{n - 1}</v>")}</row>' for n in range(1, 5))
    content = package([sheet_xml(cells_by_row)], shared=shared)
    assert grid_of(content) == [["просто"], ["жирний"], ["основа"], [" пробіли "]]


def test_inline_strings_with_runs():
    body = (
        f'<row r="1">{cell("A1", "inlineStr", "<is><t>q</t></is>")}'
        f"{cell('B1', 'inlineStr', '<is><r><t>1</t></r><r><t>2</t></r></is>')}</row>"
    )
    assert grid_of(package([sheet_xml(body)])) == [["q", "12"]]


def test_formula_results_use_the_cached_value():
    body = (
        f'<row r="1">{cell("A1", "str", "<f>A2&amp;A3</f><v>рез</v>")}{cell("B1", None, "<f>1+1</f><v>2</v>")}'
        f'{cell("C1", None, "<f>1+1</f>")}</row><row r="2">{cell("A2", None, "<v>1</v>")}</row>'
    )
    # формула без кешованого значення — порожня клітинка: ширину сітки задають лише клітинки зі значенням
    assert grid_of(package([sheet_xml(body)])) == [["рез", 2], [1, None]]


def test_booleans_errors_and_numbers():
    cells = [
        ("A1", "b", "<v>1</v>"),
        ("B1", "b", "<v>0</v>"),
        ("C1", "e", "<v>#N/A</v>"),
        ("D1", None, "<v>5</v>"),
        ("E1", "n", "<v>2.5</v>"),
        ("F1", None, "<v>1E+2</v>"),
        ("G1", None, "<v>-3</v>"),
        ("H1", None, "<v>007</v>"),
    ]
    body = "<row r='1'>" + "".join(cell(*item) for item in cells) + "</row>"
    assert grid_of(package([sheet_xml(body)])) == [[True, False, "#N/A", 5, 2.5, 100.0, -3, 7]]


def test_unparseable_number_stays_text_instead_of_failing_the_file():
    body = f'<row r="1">{cell("A1", "n", "<v>abc</v>")}</row>'
    assert grid_of(package([sheet_xml(body)])) == [["abc"]]


def test_dates_are_not_converted_without_styles():
    """Відмінність від `openpyxl`: стилі не читаємо, тож числова дата лишається порядковим номером, а `t="d"` —
    текстом ISO. Поля шаблону (день, час, тижні, група) текстові, тож розклад це не зачіпає."""
    styled = cell("A1", None, "<v>45901</v>", ' s="1"')
    body = f'<row r="1">{styled}{cell("B1", "d", "<v>2025-09-01</v>")}</row>'
    assert grid_of(package([sheet_xml(body)])) == [[45901, "2025-09-01"]]


def test_empty_values_are_none_and_not_counted():
    body = (
        f'<row r="1">{cell("A1", None, "<v/>")}{cell("B1", "inlineStr", "<is><t/></is>")}'
        f"{cell('C1', 's', '')}{cell('D1', None, '')}</row>"
    )
    assert grid_of(package([sheet_xml(body)], shared=shared_strings("<si><t>x</t></si>"))) == []


def test_cells_without_addresses_follow_their_row_and_each_other():
    body = (
        '<row r="3"><c t="inlineStr"><is><t>a</t></is></c><c t="inlineStr"><is><t>b</t></is></c></row>'
        '<row><c t="inlineStr"><is><t>c</t></is></c></row>'
    )
    assert grid_of(package([sheet_xml(body)])) == [[None, None], [None, None], ["a", "b"], ["c", None]]


@pytest.mark.parametrize("ref", ["b2", "B2", "B0002", "B" + "0" * 20 + "2"])
def test_address_spelling_does_not_move_the_cell(ref):
    body = f'<row r="2">{cell(ref, "inlineStr", "<is><t>x</t></is>")}</row>'
    assert grid_of(package([sheet_xml(body)])) == [[None, None], [None, "x"]]


def test_missing_shared_string_index_is_not_a_crash():
    body = f'<row r="1">{cell("A1", "s", "<v>5</v>")}</row>'
    assert grid_of(package([sheet_xml(body)], shared=shared_strings("<si><t>x</t></si>"))) == []


# ---------------------------------------------------------------------------------------------------------------
# Аркуші: порядок, зв'язки, межі
# ---------------------------------------------------------------------------------------------------------------


def test_sheets_come_in_workbook_order_and_chartsheets_are_skipped():
    kind = f"{REL_NS}/worksheet"
    rels = (
        f'<Relationship Id="rId1" Type="{kind}" Target="worksheets/sheet2.xml"/>'
        f'<Relationship Id="rId2" Type="{REL_NS}/chartsheet" Target="chartsheets/sheet1.xml"/>'
        f'<Relationship Id="rId3" Type="{kind}" Target="worksheets/sheet1.xml"/>'
    )
    entries = '<sheet name="B" sheetId="1" r:id="rId1"/><sheet name="C" sheetId="2" r:id="rId2"/>'
    entries += '<sheet name="A" sheetId="3" state="hidden" r:id="rId3"/>'
    first = sheet_xml(f'<row r="1">{inline("A1", "перший")}</row>')
    second = sheet_xml(f'<row r="1">{inline("A1", "другий")}</row>')
    content = package([first, second], entries=entries, rels=rels)
    assert [sheet.grid for sheet in iter_sheets(content)] == [[["другий"]], [["перший"]]]


@pytest.mark.parametrize(
    "target",
    ["worksheets/sheet1.xml", "/xl/worksheets/sheet1.xml", "../xl/worksheets/sheet1.xml"],
)
def test_relationship_target_forms_are_resolved(target):
    rels = f'<Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="{target}"/>'
    content = package([sheet_xml(f'<row r="1">{inline("A1", "x")}</row>')], rels=rels)
    assert grid_of(content) == [["x"]]


def test_sheet_is_found_through_relationships_whatever_the_part_is_called():
    rels = f'<Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="/xl/other/s.bin"/>'
    content = package([], entries='<sheet name="S" sheetId="1" r:id="rId1"/>', rels=rels)
    content = with_parts(content, {"xl/other/s.bin": sheet_xml(f'<row r="1">{inline("A1", "x")}</row>')})
    assert grid_of(content) == [["x"]]


def test_missing_relationship_or_part_is_a_file_error():
    content = package([sheet_xml()], entries='<sheet name="S" sheetId="1" r:id="rId7"/>')
    assert rejected_iter(content) == ("FILE_PARSE_FAILED", "FILE_OPEN_FAILED")
    rels = f'<Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="worksheets/absent.xml"/>'
    assert rejected_iter(package([], rels=rels, entries='<sheet name="S" sheetId="1" r:id="rId1"/>')) == (
        "FILE_PARSE_FAILED",
        "FILE_OPEN_FAILED",
    )


def test_package_without_the_workbook_part_is_not_xlsx():
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("readme.txt", "x")
    assert rejected_iter(out.getvalue()) == ("UNSUPPORTED_FILE_FORMAT", None)


def test_number_of_sheet_entries_is_limited():
    entries = "".join(f'<sheet name="S{n}" sheetId="{n}" r:id="rId1"/>' for n in range(MAX_SHEETS + 1))
    assert rejected_iter(package([sheet_xml()], entries=entries)) == ("IMPORT_LIMIT_EXCEEDED", "TOO_MANY_SHEETS")


def test_workbook_with_the_maximum_number_of_sheets_is_read():
    book = package([sheet_xml(f'<row r="1">{inline("A1", str(n))}</row>') for n in range(MAX_SHEETS)])
    assert [sheet.grid[0][0] for sheet in iter_sheets(book)] == [str(n) for n in range(MAX_SHEETS)]


def test_several_entries_pointing_at_one_part_are_rejected():
    """100 `<sheet>` на одну частину з 20 000 клітинок: `openpyxl` розбирав її щоразу (14,8 с, 792 МБ)."""
    entries = "".join(f'<sheet name="S{n}" sheetId="{n}" r:id="rId1"/>' for n in range(1, 4))
    assert rejected_iter(package([sheet_xml()], entries=entries)) == ("FILE_PARSE_FAILED", "FILE_OPEN_FAILED")
    kind = f"{REL_NS}/worksheet"
    rels = f'<Relationship Id="rId1" Type="{kind}" Target="worksheets/sheet1.xml"/>'
    rels += f'<Relationship Id="rId2" Type="{kind}" Target="/xl/worksheets/sheet1.xml"/>'
    entries = '<sheet name="A" sheetId="1" r:id="rId1"/><sheet name="B" sheetId="2" r:id="rId2"/>'
    assert rejected_iter(package([sheet_xml()], rels=rels, entries=entries)) == (
        "FILE_PARSE_FAILED",
        "FILE_OPEN_FAILED",
    )


def test_sheets_are_read_lazily_until_the_caller_stops(opened_parts):
    """Решту аркушів не відкриваємо: перший аркуш із заголовком шаблону вирішує, наступні не потрібні."""
    stream = iter_sheets(fixture_bytes("schedule_sample.xlsx"))
    assert next(stream).grid
    assert "xl/worksheets/sheet2.xml" not in opened_parts and "xl/worksheets/sheet3.xml" not in opened_parts
    assert len(list(stream)) == 2
    assert "xl/worksheets/sheet3.xml" in opened_parts


# ---------------------------------------------------------------------------------------------------------------
# Єдиний прохід: потрібні частини, не більше
# ---------------------------------------------------------------------------------------------------------------


def test_parser_does_not_touch_openpyxl(openpyxl_is_never_used):
    payload, _ = parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    assert len(payload["lessons"]) == 21
    assert not hasattr(schedule_xlsx, "openpyxl")


def test_only_the_needed_parts_are_opened(opened_parts):
    parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    assert set(opened_parts) == {WORKBOOK, WORKBOOK_RELS, SHEET}
    assert len(opened_parts) == 3, "кожну частину відкрито не більше одного разу"


def vector_hyperlink_range(base: bytes) -> bytes:
    tail = b'</sheetData><hyperlinks><hyperlink ref="A1:AD100000" location="A1"/></hyperlinks>'
    return rewrite(base, {SHEET: lambda d: d.replace(b"</sheetData>", tail)})


def vector_images(base: bytes) -> bytes:
    anchors = b"".join(
        b'<xdr:pic><xdr:blipFill><a:blip r:embed="rId%d"/></xdr:blipFill></xdr:pic>' % n for n in range(30)
    )
    rels = "".join(f'<Relationship Id="rId{n}" Type="{REL_NS}/image" Target="../media/image1.png"/>' for n in range(30))
    parts = {
        "xl/media/image1.png": b"\x89PNG\r\n\x1a\n" + b"\x00" * (40 << 20),
        "xl/drawings/drawing1.xml": b"<xdr:wsDr>" + anchors + b"</xdr:wsDr>",
        "xl/drawings/_rels/drawing1.xml.rels": f'<Relationships xmlns="{PKG_REL_NS}">{rels}</Relationships>'.encode(),
        "xl/worksheets/_rels/sheet1.xml.rels": (
            f'<Relationships xmlns="{PKG_REL_NS}"><Relationship Id="rId1" Type="{REL_NS}/drawing" '
            f'Target="../drawings/drawing1.xml"/></Relationships>'
        ).encode(),
    }
    tail = b'</sheetData><drawing xmlns:r="' + REL_NS.encode() + b'" r:id="rId1"/>'
    return with_parts(rewrite(base, {SHEET: lambda d: d.replace(b"</sheetData>", tail)}), parts)


def vector_external_links(base: bytes) -> bytes:
    link = b"<externalLink><sheetData>" + b'<row><c r="A1"><v>1</v></c></row>' * 15_000 + b"</sheetData></externalLink>"
    refs = "".join(f'<externalReference r:id="rId{100 + n}"/>' for n in range(100))
    rels = "".join(
        f'<Relationship Id="rId{100 + n}" Type="{REL_NS}/externalLink" Target="externalLinks/externalLink1.xml"/>'
        for n in range(100)
    )
    return with_parts(
        rewrite(
            base,
            {
                WORKBOOK: lambda d: with_r_prefix(d).replace(
                    b"</sheets>", b"</sheets><externalReferences>" + refs.encode() + b"</externalReferences>"
                ),
                WORKBOOK_RELS: lambda d: d.replace(b"</Relationships>", rels.encode() + b"</Relationships>"),
            },
        ),
        {"xl/externalLinks/externalLink1.xml": link},
    )


def with_r_prefix(workbook: bytes) -> bytes:
    """`openpyxl` оголошує `xmlns:r` лише на `<sheet>`; для елементів поза ним префікс оголошуємо на кореневому."""
    return workbook.replace(b"<workbook ", f'<workbook xmlns:r="{REL_NS}" '.encode(), 1)


def vector_pivot_caches(base: bytes) -> bytes:
    caches = "".join(f'<pivotCache cacheId="{n}" r:id="rId500"/>' for n in range(10_000))
    tail = f"<pivotCaches>{caches}</pivotCaches></workbook>".encode()
    return rewrite(base, {WORKBOOK: lambda d: with_r_prefix(d).replace(b"</workbook>", tail)})


def vector_comments(base: bytes) -> bytes:
    comments = b"<comments><commentList>" + b'<comment ref="A1:AD10000"><text><t>x</t></text></comment>' * 10_000
    comments += b"</commentList></comments>"
    rels = "".join(f'<Relationship Id="rId{n}" Type="{REL_NS}/comments" Target="../comments1.xml"/>' for n in range(50))
    parts = {
        "xl/comments1.xml": comments,
        "xl/worksheets/_rels/sheet1.xml.rels": f'<Relationships xmlns="{PKG_REL_NS}">{rels}</Relationships>'.encode(),
    }
    return with_parts(base, parts)


def vector_comment_range(base: bytes) -> bytes:
    comments = (
        b'<comments><commentList><comment ref="A1:XFD1048576"><text><t>x</t></text></comment></commentList></comments>'
    )
    return with_parts(base, {"xl/comments1.xml": comments})


def vector_bloated_styles(base: bytes) -> bytes:
    bloat = b'<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' * 900_000
    return rewrite(base, {"xl/styles.xml": lambda d: d.replace(b"</cellXfs>", bloat + b"</cellXfs>")})


def vector_defined_names(base: bytes) -> bytes:
    names = b'<definedName name="n">Sheet!$A$1</definedName>' * 300_000
    return rewrite(
        base, {WORKBOOK: lambda d: d.replace(b"<definedNames/>", b"<definedNames>" + names + b"</definedNames>")}
    )


VECTORS = [
    vector_hyperlink_range,
    vector_images,
    vector_external_links,
    vector_pivot_caches,
    vector_comments,
    vector_comment_range,
    vector_bloated_styles,
]


def test_workbook_with_a_flood_of_defined_names_is_rejected_quickly(openpyxl_is_never_used):
    """Книга — службова частина, яку ми читаємо цілком (за нею шукаємо аркуші), тож для неї діє менший ліміт
    елементів: 300 000 імен у `workbook.xml` відхиляються, а не ігноруються."""
    started = time.monotonic()
    assert rejected(vector_defined_names(build_xlsx([row()]))) == "IMPORT_LIMIT_EXCEEDED"
    assert time.monotonic() - started < TIME_LIMIT


@pytest.mark.parametrize("make", VECTORS, ids=lambda make: make.__name__)
def test_amplification_vectors_from_the_review_are_ignored(make, opened_parts, openpyxl_is_never_used):
    """Вектори п'ятого рев'ю (10–35 с і до 1,4 ГБ на файл у десятки КБ): те, що ми не читаємо, не шкодить."""
    content = make(build_xlsx([row()]))
    opened_parts.clear()
    started = time.monotonic()
    payload, _ = parse_schedule_xlsx(content)
    assert time.monotonic() - started < TIME_LIMIT
    assert len(payload["lessons"]) == 1
    assert set(opened_parts) <= {WORKBOOK, WORKBOOK_RELS, SHEET}


# ---------------------------------------------------------------------------------------------------------------
# Межі: клітинки, рядки й колонки, об'єднання, текст
# ---------------------------------------------------------------------------------------------------------------


def dense_rows(rows: int, columns: int, first_row: int = 100) -> str:
    letters = [chr(ord("A") + n) if n < 26 else "A" + chr(ord("A") + n - 26) for n in range(columns)]
    return "".join(
        f'<row r="{n}">' + "".join(f'<c r="{letter}{n}"><v>1</v></c>' for letter in letters) + "</row>"
        for n in range(first_row, first_row + rows)
    )


def test_limits_are_small_and_explicit():
    assert (MAX_SHEET_ROWS, MAX_SHEET_COLUMNS, MAX_BOOK_CELLS, MAX_SHEETS) == (10_000, 30, 100_000, 20)
    assert 24_000 < MAX_CELL_TEXT_CHARS, "зафіксовані тести hardening обробляють клітинку з 24 000 знаків"
    assert MAX_CELL_TEXT_CHARS < MAX_BOOK_TEXT_CHARS


def test_cells_are_counted_over_the_whole_workbook_not_per_sheet():
    rows = 3000
    assert rows * 20 < MAX_BOOK_CELLS < 2 * rows * 20, "кожен аркуш окремо в межах, а два разом — ні"
    sheet = sheet_xml(dense_rows(rows, 20, first_row=1))
    assert rejected_iter(package([sheet, sheet])) == ("IMPORT_LIMIT_EXCEEDED", "SHEET_TOO_LARGE")


def test_dense_sheet_within_the_cell_limit_is_read():
    rows = MAX_BOOK_CELLS // MAX_SHEET_COLUMNS - 10
    grid = grid_of(package([sheet_xml(dense_rows(rows, MAX_SHEET_COLUMNS, first_row=1))]))
    assert len(grid) == rows and len(grid[0]) == MAX_SHEET_COLUMNS


@pytest.mark.parametrize("ref", [f"A{MAX_SHEET_ROWS}", "AD1", f"ad{MAX_SHEET_ROWS}"])
def test_valued_cell_in_the_last_allowed_row_and_column_is_read(ref):
    body = f'<row r="1">{cell(ref, None, "<v>1</v>")}</row>'
    assert any(value == 1 for values in grid_of(package([sheet_xml(body)])) for value in values)


@pytest.mark.parametrize(
    "ref",
    [
        f"A{MAX_SHEET_ROWS + 1}",
        "AE1",
        "ad10001",
        "ae12",
        "A" + "0" * 12 + str(MAX_SHEET_ROWS + 1),
        "A" + "9" * 41,
        "A" + "0" * 40 + "1",
    ],
)
def test_valued_cell_outside_the_sheet_limits_is_rejected_whatever_its_spelling(ref):
    """Значення поза межами не губиться мовчки (правило «перевищення не обрізається»)."""
    body = f'<row r="1">{cell(ref, None, "<v>1</v>")}</row>'
    assert rejected_iter(package([sheet_xml(body)])) == ("IMPORT_LIMIT_EXCEEDED", "SHEET_TOO_LARGE")


@pytest.mark.parametrize("ref", ["AD10000", "ad10000", "AD0000000000010000", "XFD1048576", "A9999999", "AF12"])
def test_empty_formatted_cell_far_away_costs_nothing(ref):
    """`iter_rows` створив би 300 000 об'єктів на аркуш (20 аркушів: 11–18 с, 1,2 ГБ); порожні клітинки не читаємо."""
    far = sheet_xml(f'<row r="1"><c r="{ref}" s="0"/></row>')
    started = time.monotonic()
    assert [sheet.grid for sheet in iter_sheets(package([far] * MAX_SHEETS))] == [[]] * MAX_SHEETS
    assert time.monotonic() - started < TIME_LIMIT


def test_cells_without_addresses_in_a_far_row_cost_nothing():
    cells = '<c s="0"/>' * MAX_SHEET_COLUMNS
    far = sheet_xml(f'<row r="{MAX_SHEET_ROWS}">{cells}</row>')
    started = time.monotonic()
    assert all(not sheet.grid for sheet in iter_sheets(package([far] * MAX_SHEETS)))
    assert time.monotonic() - started < TIME_LIMIT


def test_merged_ranges_are_limited_by_area():
    content = with_merge_ref(build_xlsx([row(), row(day=None, group="2")], merge_days=[(11, 12)]), "A11:A600000")
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_merged_ranges_with_a_hyphen_prefix_are_counted():
    def with_prefix(data: bytes) -> bytes:
        return data.replace(b"<mergeCell ", f'<m-x:mergeCell xmlns:m-x="{MAIN_NS}" '.encode())

    base = with_merge_ref(build_xlsx([row(), row(day=None, group="2")], merge_days=[(11, 12)]), "A11:A600000")
    assert rejected(rewrite(base, {SHEET: with_prefix})) == "IMPORT_LIMIT_EXCEEDED"


def test_many_single_cell_merges_are_counted():
    merges = "".join(f'<mergeCell ref="A{n}:A{n}"/>' for n in range(1, MAX_MERGED_CELLS + 2))
    body = f"<mergeCells>{merges}</mergeCells>"
    assert rejected_iter(package([sheet_xml("", body)])) == ("IMPORT_LIMIT_EXCEEDED", "MERGED_RANGE_TOO_LARGE")


@pytest.mark.parametrize(
    ("ref", "expected"),
    [
        ("A11:A20", (11, 1, 20, 1)),
        ("a11:b12", (11, 1, 12, 2)),
        ("A20:A11", (11, 1, 20, 1)),
        ("$A$1:$B$2", (1, 1, 2, 2)),
    ],
)
def test_merge_ranges_are_normalised(ref, expected):
    sheet = next(iter_sheets(package([sheet_xml("", f'<mergeCells><mergeCell ref="{ref}"/></mergeCells>')])))
    assert sheet.merges == [expected]


@pytest.mark.parametrize("ref", ["A1", "", "A1:", "что-то", "A1:B2:C3"])
def test_unparseable_merge_range_is_a_file_error(ref):
    body = f'<mergeCells><mergeCell ref="{ref}"/></mergeCells>'
    assert rejected_iter(package([sheet_xml("", body)])) == ("FILE_PARSE_FAILED", "INVALID_MERGE")


def test_cell_text_is_limited():
    ok = "а" * MAX_CELL_TEXT_CHARS
    assert grid_of(package([sheet_xml(f'<row r="1">{inline("A1", ok)}</row>')])) == [[ok]]
    too_long = sheet_xml(f'<row r="1">{inline("A1", ok + "б")}</row>')
    assert rejected_iter(package([too_long])) == ("IMPORT_LIMIT_EXCEEDED", "CELL_TEXT_TOO_LONG")


def test_cell_text_limit_counts_all_runs_of_a_cell():
    runs = "".join("<r><t>" + "а" * (MAX_CELL_TEXT_CHARS // 4) + "</t></r>" for _ in range(5))
    body = f'<row r="1">{cell("A1", "inlineStr", f"<is>{runs}</is>")}</row>'
    assert rejected_iter(package([sheet_xml(body)])) == ("IMPORT_LIMIT_EXCEEDED", "CELL_TEXT_TOO_LONG")


def test_formula_string_result_is_limited_too():
    body = f'<row r="1">{cell("A1", "str", "<f>x</f><v>" + "а" * (MAX_CELL_TEXT_CHARS + 1) + "</v>")}</row>'
    assert rejected_iter(package([sheet_xml(body)])) == ("IMPORT_LIMIT_EXCEEDED", "CELL_TEXT_TOO_LONG")


def test_long_shared_string_is_rejected_only_when_a_cell_uses_it():
    """Один рядок на 7,5 млн знаків давав 60 с у `_find_header`. Довгий рядок не зберігаємо, але й файл не
    відхиляємо, доки на нього ніхто не посилається."""
    shared = shared_strings(f"<si><t>{'a' * 7_500_000}</t></si>", "<si><t>коротко</t></si>")
    unused = sheet_xml(f'<row r="1">{cell("A1", "s", "<v>1</v>")}</row>')
    started = time.monotonic()
    assert grid_of(package([unused], shared=shared)) == [["коротко"]]
    used = sheet_xml(f'<row r="1">{cell("A1", "s", "<v>0</v>")}</row>')
    assert rejected_iter(package([used], shared=shared)) == ("IMPORT_LIMIT_EXCEEDED", "CELL_TEXT_TOO_LONG")
    assert time.monotonic() - started < 5.0


def test_long_shared_string_referenced_by_many_cells_exhausts_the_text_budget():
    """Один довгий спільний рядок, на який посилаються десятки клітинок: 7,5 млн знаків × 60 клітинок давали 60 с у
    `_find_header`. Бюджет тексту рахує кожне посилання, тож такий файл відхиляється одразу."""
    text = "a" * (MAX_CELL_TEXT_CHARS - 1)
    references = MAX_BOOK_TEXT_CHARS // len(text) + 2
    rows = "".join(f'<row r="{n}">{cell(f"A{n}", "s", "<v>0</v>")}</row>' for n in range(1, references + 1))
    content = package([sheet_xml(rows)], shared=shared_strings(f"<si><t>{text}</t></si>"))
    started = time.monotonic()
    assert rejected_iter(content) == ("IMPORT_LIMIT_EXCEEDED", "SHEET_TOO_LARGE")
    assert time.monotonic() - started < TIME_LIMIT


def test_cell_of_24000_characters_is_still_processed():
    """Зафіксовані тести hardening: така клітинка обробляється швидко й без відмови."""
    cell_text = "а. " * 8000
    started = time.monotonic()
    payload, _ = parse_one(course=cell_text)
    assert time.monotonic() - started < TIME_LIMIT
    assert len(payload["courses"]) == 1


def test_course_cell_just_under_the_split_limit_is_processed_quickly():
    cell_text = "а. " * 166  # 498 знаків: розбиття на курс і викладача виконується
    started = time.monotonic()
    payload, _ = parse_one(course=cell_text)
    assert time.monotonic() - started < TIME_LIMIT
    assert len(payload["courses"]) == 1


def test_too_many_lesson_records_is_rejected_not_truncated(monkeypatch):
    monkeypatch.setattr(schedule_common, "MAX_LESSON_RECORDS", 3)
    rows = [row(time=f"{hour}:00-{hour}:50", group=str(hour)) for hour in range(8, 13)]
    assert rejected(build_xlsx(rows)) == "IMPORT_LIMIT_EXCEEDED"
    parse_schedule_xlsx(build_xlsx(rows[:3]))


# ---------------------------------------------------------------------------------------------------------------
# XML-захист частин, які ми читаємо: сутності, кодування, коментарі, розмір, бюджети
# ---------------------------------------------------------------------------------------------------------------


def readable_parts() -> dict[str, bytes]:
    """Частини, які читач відкриває: книга, зв'язки, аркуш і спільні рядки."""
    cells = f'<row r="1">{cell("A1", "s", "<v>0</v>")}</row>'
    content = package([sheet_xml(cells)], shared=shared_strings("<si><t>x</t></si>"))
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def repack(parts: dict[str, bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in parts.items():
            archive.writestr(name, data)
    return out.getvalue()


def altered(part: str, change: Callable[[bytes], bytes]) -> bytes:
    parts = readable_parts()
    parts[part] = change(parts[part])
    return repack(parts)


READ_PARTS = [WORKBOOK, WORKBOOK_RELS, "xl/worksheets/sheet1.xml", SHARED]


def test_baseline_package_is_readable():
    assert grid_of(repack(readable_parts())) == [["x"]]


@pytest.mark.parametrize("part", READ_PARTS)
def test_xml_entities_after_a_long_prolog_are_rejected(part):
    def with_entities(data: bytes) -> bytes:
        end = data.index(b"?>") + 2 if data.startswith(b"<?xml") else 0
        return data[:end] + b" " * 70_000 + b'<!DOCTYPE r [<!ENTITY a "b">]>' + data[end:]

    assert rejected_iter(altered(part, with_entities)) == ("FILE_PARSE_FAILED", "XML_ENTITIES")


@pytest.mark.parametrize("part", READ_PARTS)
@pytest.mark.parametrize(
    "encode",
    [
        pytest.param(
            lambda text: text.replace('encoding="UTF-8"', 'encoding="UTF-16"').encode("utf-16"), id="UTF-16 з BOM"
        ),
        pytest.param(lambda text: text.encode("utf-16-be"), id="UTF-16BE без BOM"),
        pytest.param(lambda text: text.encode("utf-16-le"), id="UTF-16LE без BOM"),
        pytest.param(lambda text: text.encode("utf-32-le"), id="UTF-32LE без BOM"),
        pytest.param(lambda text: text.encode("utf-32-be"), id="UTF-32BE без BOM"),
    ],
)
def test_parts_in_utf16_or_utf32_are_rejected(part, encode):
    assert rejected_iter(altered(part, lambda data: encode(data.decode("utf-8"))))[0] == "FILE_PARSE_FAILED"


@pytest.mark.parametrize("part", READ_PARTS)
def test_comment_inside_a_read_part_is_rejected(part):
    """8000 незакритих `<mergeCell ` у коментарі тримали старий парсер 14 с; коментарі не потрібні документу."""
    trap = b"<!--" + b"<mergeCell " * 8000 + b"-->"
    content = altered(part, lambda data: data.replace(b"</", trap + b"</", 1))
    started = time.monotonic()
    assert rejected_iter(content)[0] == "FILE_PARSE_FAILED"
    assert time.monotonic() - started < TIME_LIMIT


@pytest.mark.parametrize("part", READ_PARTS)
def test_processing_instruction_inside_a_read_part_is_rejected(part):
    assert rejected_iter(altered(part, lambda data: data.replace(b"</", b"<?pi x?></", 1)))[0] == "FILE_PARSE_FAILED"


@pytest.mark.parametrize("padding", [5000, 200_000])
def test_whitespace_before_the_xml_declaration_is_rejected(padding):
    assert rejected_iter(altered(SHEET, lambda data: b" " * padding + data))[0] == "FILE_PARSE_FAILED"


def test_malformed_xml_in_a_read_part_is_a_file_error():
    assert rejected_iter(altered(SHEET, lambda data: data[: len(data) // 2])) == (
        "FILE_PARSE_FAILED",
        "FILE_OPEN_FAILED",
    )


def test_utf8_bom_is_accepted():
    assert grid_of(altered(SHEET, lambda data: b"\xef\xbb\xbf" + data)) == [["x"]]


def test_parts_the_reader_never_opens_are_never_parsed():
    """Нечитані частини не шкодять, тож їх не розбираємо й не відхиляємо: ні сутностей, ні коментарів, ні `.html`
    із `<br>`, ні невідомих розширень, ні двійкових даних (раніше такі файли відхилялися хибно)."""
    parts = readable_parts()
    parts.update(
        {
            "docProps/core.xml": b'<!DOCTYPE r [<!ENTITY a "b">]><r/><!-- c -->',
            "[Content_Types].xml": b"\xff\xfe<\x00",
            "xl/embeddings/page.html": b"<html><body>a<br>b</body></html>",
            "xl/media/icon.svg": b"<svg><g/></svg>",
            "xl/media/image1.png": b"\x89PNG\r\n\x1a\n" + b"\x00" * 100,
            "xl/fonts/font1.odttf": b"\x13\x37" * 200,
            "xl/embeddings/nested.xlsx": b"PK\x03\x04" + b"\x00" * 50,
            "xl/drawings/vmlDrawing1.vml": b"<xml><v:shape><br></v:shape></xml>",
            "xl/media/data.dat": b"x",
        }
    )
    assert grid_of(repack(parts)) == [["x"]]


def test_part_over_the_size_limit_is_rejected():
    """Довгий токен дає квадратичний час у старих версіях libexpat (2.5.0), версія на сервері невідома."""
    padding = b" " * (MAX_XML_PART_BYTES + 1)
    content = altered(SHEET, lambda data: data.replace(b"<sheetData>", b"<sheetData>" + padding))
    assert rejected_iter(content) == ("IMPORT_LIMIT_EXCEEDED", "SHEET_TOO_LARGE")


def test_service_part_over_its_smaller_size_limit_is_rejected():
    padding = b" " * (MAX_XML_PART_BYTES_OTHER + 1)
    content = altered(WORKBOOK, lambda data: data.replace(b"</workbook>", padding + b"</workbook>"))
    assert rejected_iter(content) == ("IMPORT_LIMIT_EXCEEDED", "SHEET_TOO_LARGE")


def test_sheet_with_a_flood_of_empty_elements_is_rejected():
    flood = b"<foo/>" * (MAX_ELEMENTS_PER_LARGE_PART + 1)
    content = altered(SHEET, lambda data: data.replace(b"<sheetData>", b"<sheetData>" + flood))
    assert rejected_iter(content) == ("IMPORT_LIMIT_EXCEEDED", "SHEET_TOO_LARGE")


def test_flood_of_elements_below_the_limit_is_read():
    flood = b"<foo/>" * (MAX_ELEMENTS_PER_LARGE_PART // 2)
    assert grid_of(altered(SHEET, lambda data: data.replace(b"<sheetData>", b"<sheetData>" + flood))) == [["x"]]


def test_total_xml_size_of_the_read_parts_is_limited():
    """Кілька великих частин під ліміт кожної разом дають понад 9 с у старих версіях libexpat."""
    padding = b" " * (MAX_XML_PART_BYTES - 1000)
    big = sheet_xml("", "").replace(b"<sheetData>", b"<sheetData>" + padding)
    count = MAX_XML_TOTAL_BYTES // len(padding) + 1
    assert rejected_iter(package([big] * count))[0] == "IMPORT_LIMIT_EXCEEDED"


def test_number_of_zip_entries_is_limited():
    parts = readable_parts()
    parts.update({f"xl/media/f{n}.bin": b"x" for n in range(MAX_ZIP_ENTRIES + 1)})
    assert rejected_iter(repack(parts)) == ("IMPORT_LIMIT_EXCEEDED", "TOO_MANY_PARTS")


def test_reading_has_a_wall_clock_budget(monkeypatch):
    """Страхівка від повільного парсера на сервері з іншою libexpat."""
    monkeypatch.setattr(schedule_ooxml_container, "MAX_SCAN_SECONDS", -1.0)
    assert rejected_iter(repack(readable_parts())) == ("IMPORT_LIMIT_EXCEEDED", "SCAN_TIMEOUT")


def test_declared_unpacked_size_over_the_limit_is_rejected():
    parts = readable_parts()
    parts["padding.bin"] = b"\x00" * (60 << 20)
    assert rejected_iter(repack(parts))[0] == "IMPORT_LIMIT_EXCEEDED"


# ---------------------------------------------------------------------------------------------------------------
# Дрібні правила шаблону, які раніше виправляли за рев'ю: тире Word, звичайні файли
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


def test_ordinary_files_are_not_affected():
    payload, _ = parse_schedule_xlsx(build_xlsx([row(), row(day="Вівторок", group="2")]))
    assert len(payload["lessons"]) == 2
    with pytest.raises(ScheduleParseError):
        parse_schedule_xlsx(b"PK\x03\x04 not a zip")


# ---------------------------------------------------------------------------------------------------------------
# Шосте ШІ-рев'ю PR #137: рядок 0 (Б1), кожна частина один раз (З1), довге число (З2)
# ---------------------------------------------------------------------------------------------------------------

FILE_OPEN_FAILED = ("FILE_PARSE_FAILED", "FILE_OPEN_FAILED")


@pytest.mark.parametrize("ref", ["A0", "A00", "a0", "$A$0", "B000"])
def test_valued_cell_in_row_zero_is_a_file_error(ref):
    """Рядки нумеруються з 1: адреса з рядком 0 давала `grid[-1]` — `IndexError` або значення не в тому рядку."""
    body = f'<row r="1">{cell(ref, None, "<v>5</v>")}</row>'
    assert rejected_iter(package([sheet_xml(body)])) == FILE_OPEN_FAILED


def test_cell_in_row_zero_is_not_moved_into_the_last_row():
    body = f'<row r="2">{cell("A2", None, "<v>7</v>")}</row><row r="1">{cell("A0", None, "<v>5</v>")}</row>'
    assert rejected_iter(package([sheet_xml(body)])) == FILE_OPEN_FAILED


@pytest.mark.parametrize("number", ["0", "000", "0" * 10, "0" * 40])
def test_row_number_zero_is_a_file_error(number):
    body = f'<row r="{number}"><c t="inlineStr"><is><t>x</t></is></c></row>'
    assert rejected_iter(package([sheet_xml(body)])) == FILE_OPEN_FAILED


def test_empty_formatted_cell_in_row_zero_costs_nothing():
    assert grid_of(package([sheet_xml('<row r="1"><c r="A0" s="0"/></row>')])) == []


@pytest.mark.parametrize("ref", ["A0:A3", "A3:A0", "$A$0:B2", "B0:A0", "A00:A3"])
def test_merge_range_with_row_zero_is_invalid(ref):
    body = f'<mergeCells><mergeCell ref="{ref}"/></mergeCells>'
    assert rejected_iter(package([sheet_xml("", body)])) == ("FILE_PARSE_FAILED", "INVALID_MERGE")


@pytest.mark.parametrize("ref", ["A1", "a1", "$A$1"])
def test_row_one_is_still_the_first_row(ref):
    body = f'<row r="1">{cell(ref, None, "<v>5</v>")}</row>'
    assert grid_of(package([sheet_xml(body)])) == [[5]]
    merged = sheet_xml("", '<mergeCells><mergeCell ref="A1:A1"/></mergeCells>')
    assert next(iter_sheets(package([merged]))).merges == [(1, 1, 1, 1)]


def test_workbook_part_cannot_be_read_again_as_a_sheet():
    """Кожна частина пакета відкривається один раз: `workbook.xml` як аркуш давав другий (і третій) розбір."""
    rels = f'<Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="workbook.xml"/>'
    content = package([], entries='<sheet name="S" sheetId="1" r:id="rId1"/>', rels=rels)
    assert rejected_iter(content) == FILE_OPEN_FAILED


def test_workbook_part_cannot_be_read_again_as_shared_strings():
    rels = (
        f'<Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>'
        f'<Relationship Id="rId2" Type="{REL_NS}/sharedStrings" Target="workbook.xml"/>'
    )
    assert rejected_iter(package([sheet_xml()], rels=rels)) == FILE_OPEN_FAILED


def test_shared_strings_part_cannot_also_be_a_sheet():
    rels = (
        f'<Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>'
        f'<Relationship Id="rId2" Type="{REL_NS}/sharedStrings" Target="worksheets/sheet1.xml"/>'
    )
    assert rejected_iter(package([sheet_xml()], rels=rels)) == FILE_OPEN_FAILED


@pytest.mark.parametrize("digits", [31, 4300, 4301, 5000])
def test_long_number_stays_text_whatever_the_python_digit_limit(digits):
    """Довге число — текст за явним правилом читача, а не помилка відкриття через `int_max_str_digits`."""
    text = "9" * digits
    body = f'<row r="1">{cell("A1", None, f"<v>{text}</v>")}</row>'
    assert grid_of(package([sheet_xml(body)])) == [[text]]


def test_number_of_the_maximum_length_is_still_a_number():
    text = "9" * 30
    body = f'<row r="1">{cell("A1", None, f"<v>{text}</v>")}</row>'
    assert grid_of(package([sheet_xml(body)])) == [[int(text)]]


# ---------------------------------------------------------------------------------------------------------------
# Сьоме ШІ-рев'ю PR #137: адреса лише з ASCII-цифрами (`\d` приймав і арабсько-індійські)
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("ref", ["A٣", "A١٠", "A３"])
def test_cell_address_with_non_ascii_digits_is_a_file_error(ref):
    """Рядок у адресі — ASCII-цифри, як і в `<row r>`: `A٣` не має тихо ставати рядком 3."""
    body = f'<row r="1">{cell(ref, None, "<v>5</v>")}</row>'
    assert rejected_iter(package([sheet_xml(body)])) == FILE_OPEN_FAILED


@pytest.mark.parametrize("ref", ["A٣:A5", "A1:A٥", "A１:A2"])
def test_merge_range_with_non_ascii_digits_is_invalid(ref):
    body = f'<mergeCells><mergeCell ref="{ref}"/></mergeCells>'
    assert rejected_iter(package([sheet_xml("", body)])) == ("FILE_PARSE_FAILED", "INVALID_MERGE")
