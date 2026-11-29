"""Крайні випадки розбору DOCX (Епік 4, 4.7; рев'ю PR #180, пп. 1, 4, 8).

Окремий файл: зафіксовані `test_parser_schedule_docx.py` і `test_parser_schedule_docx_repeated_header.py` не
змінюються. БД не потрібна.
"""

import io

import docx
from app.parsers.schedule_docx import parse_schedule_docx
from conftest import fixture_bytes
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from test_parser_schedule_docx import COURSE, HEADER, SEMESTER_LINE, build_docx, row

W = nsdecls("w")
TEXT_BOX = (
    f"<w:r {W}><w:pict><w:txbxContent><w:p><w:r><w:t>ШУМ</w:t></w:r></w:p></w:txbxContent></w:pict></w:r>"
)


def _save(document) -> bytes:
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


def _document_with(course: str = COURSE):
    document = docx.Document()
    document.add_paragraph(SEMESTER_LINE)
    table = document.add_table(rows=2, cols=6)
    for index, text in enumerate(HEADER):
        table.cell(0, index).text = text
    for index, text in enumerate(row(course=course)):
        table.cell(1, index).text = text
    return document, table


def test_text_box_inside_a_cell_is_not_part_of_the_cell():
    document, table = _document_with(course="Алгебра, Іваненко О.П.")
    table.cell(1, 2).paragraphs[0]._p.append(parse_xml(TEXT_BOX))
    payload, _ = parse_schedule_docx(_save(document))
    assert [c["name"] for c in payload["courses"]] == ["Алгебра"]


def test_text_box_in_the_semester_paragraph_does_not_change_the_period():
    document = docx.Document()
    paragraph = document.add_paragraph(SEMESTER_LINE)  # весняний семестр
    paragraph._p.append(
        parse_xml(
            f"<w:r {W}><w:pict><w:txbxContent><w:p><w:r><w:t>Розклад занять осінній</w:t></w:r></w:p>"
            "</w:txbxContent></w:pict></w:r>"
        )
    )
    table = document.add_table(rows=2, cols=6)
    for index, text in enumerate(HEADER):
        table.cell(0, index).text = text
    for index, text in enumerate(row()):
        table.cell(1, index).text = text
    payload, _ = parse_schedule_docx(_save(document))
    assert payload["periodEvidence"]["semester"] == "SPRING"


def test_tab_in_paragraph_properties_adds_no_leading_space():
    document, table = _document_with(course="Алгебра, Іваненко О.П.")
    paragraph = table.cell(1, 2).paragraphs[0]._p
    paragraph.insert(0, parse_xml(f'<w:pPr {W}><w:tabs><w:tab w:val="left" w:pos="100"/></w:tabs></w:pPr>'))
    payload, _ = parse_schedule_docx(_save(document))
    assert [c["name"] for c in payload["courses"]] == ["Алгебра"]


def test_tab_between_words_is_a_space():
    document, table = _document_with(course="Алгебра")
    paragraph = table.cell(1, 2).paragraphs[0]._p
    paragraph.append(parse_xml(f"<w:r {W}><w:tab/><w:t>і геометрія</w:t></w:r>"))
    payload, _ = parse_schedule_docx(_save(document))
    assert [c["name"] for c in payload["courses"]] == ["Алгебра і геометрія"]


def test_non_ascii_digit_in_grid_span_is_not_a_merge_and_does_not_crash():
    document, table = _document_with()
    cell_properties = table.cell(1, 5)._tc.get_or_add_tcPr()
    cell_properties.append(parse_xml(f'<w:gridSpan {W} w:val="²"/>'))
    payload, warnings = parse_schedule_docx(_save(document))
    assert len(payload["lessons"]) == 1 and warnings == []


def test_sample_is_unchanged_by_the_hardening():
    payload, warnings = parse_schedule_docx(fixture_bytes("schedule_sample.docx"))
    assert payload["unresolvedRecords"] == [] and warnings == []
    assert len(build_docx([row()])) > 0
