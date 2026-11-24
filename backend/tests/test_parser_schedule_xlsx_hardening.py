"""Парсер розкладів XLSX: правки за ШІ-рев'ю PR (Епік 4, 4.1; `data-model.md` §6.3.1, `overview.md` §8).

Окремий файл від зафіксованого `test_parser_schedule_xlsx.py`, який не змінюється. БД не потрібна. Тести лімітів
будують «небезпечні» файли малого розміру: без обмежень парсер витратив би секунди й гігабайти пам'яті.
"""
import io
import re
import time
import zipfile

import pytest
from app.parsers import schedule_ooxml_container
from app.parsers.schedule_common import ScheduleParseError
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from test_parser_schedule_xlsx import build_xlsx, parse_one, row

TIME_LIMIT_SECONDS = 5.0


def with_merge_ref(content: bytes, new_ref: str) -> bytes:
    """Той самий файл, але діапазон об'єднання в XML аркуша замінено на `new_ref` (без побудови великої книги)."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename == "xl/worksheets/sheet1.xml":
                data = re.sub(rb'(<mergeCell ref=")[^"]+(")', rb"\g<1>" + new_ref.encode() + rb"\g<2>", data)
            dst.writestr(item, data)
    return out.getvalue()


def rejected(content: bytes) -> str:
    started = time.monotonic()
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(content)
    assert time.monotonic() - started < TIME_LIMIT_SECONDS, "ліміт має спрацювати до побудови великої сітки"
    return exc.value.code


# ---------------------------------------------------------------------------------------------------------------
# Ліміти аркуша й об'єднань
# ---------------------------------------------------------------------------------------------------------------


def test_sparse_cell_far_below_the_table_is_rejected_without_building_the_grid():
    content = build_xlsx([row()], extra={"AN300000": "x"})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


def test_cell_far_to_the_right_is_rejected():
    content = build_xlsx([row()], extra={"ZZ12": "x"})
    assert rejected(content) == "IMPORT_LIMIT_EXCEEDED"


@pytest.mark.parametrize("ref", ["A11:A400000", "A11:XFD1048576"])
def test_huge_merge_range_is_rejected_before_the_workbook_is_loaded(ref):
    base = build_xlsx([row(), row(day=None, group="2")], merge_days=[(11, 12)])
    assert rejected(with_merge_ref(base, ref)) == "IMPORT_LIMIT_EXCEEDED"


def test_ordinary_merge_ranges_are_not_limited():
    rows = [row(day="Середа", time=f"{h}:00-{h}:50", group=str(h)) for h in range(8, 20)]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows, merge_days=[(11, 22)]))
    assert len(payload["lessons"]) == 12


def test_more_group_records_than_the_limit_is_rejected_not_truncated():
    """`overview.md` §8: 5000 записів груп у всіх джерелах; перевищення не обрізається мовчки."""
    labels = ",".join(f"Г{n}" for n in range(5001))
    assert rejected(build_xlsx([row(group=labels)])) == "IMPORT_LIMIT_EXCEEDED"


def test_defusedxml_guards_the_xml_reader():
    """Захист від XML-сутностей дає `defusedxml` у контейнері читача (раніше — через `openpyxl`); зміна залежностей
    його не знімає. Замінює тест `test_defusedxml_is_active_for_openpyxl` (рішення Т1, 24.11: застосунок більше не
    використовує `openpyxl`)."""
    assert schedule_ooxml_container.XMLParser.__module__.startswith("defusedxml")
    out = io.BytesIO()
    source = io.BytesIO(build_xlsx([row()]))
    with zipfile.ZipFile(source) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename == "xl/worksheets/sheet1.xml":
                end = data.index(b"?>") + 2 if data.startswith(b"<?xml") else 0
                data = data[:end] + b'<!DOCTYPE r [<!ENTITY a "b">]>' + data[end:]
            dst.writestr(item, data)
    assert rejected(out.getvalue()) == "FILE_PARSE_FAILED"


# ---------------------------------------------------------------------------------------------------------------
# Тижні: дуже довге число не виходить за межі контракту
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("text", ["9" * 5000, "1-" + "9" * 5000, "5," + "9" * 5000, "0" * 5000])
def test_extremely_long_number_in_weeks_is_unknown_with_warning(text):
    payload, warnings = parse_one(weeks=text)
    lesson = payload["lessons"][0]
    assert lesson["weeks"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert lesson["day"] == 1


# ---------------------------------------------------------------------------------------------------------------
# Курс і викладач
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("cell", "course", "teacher"),
    [
        # слово з крапкою в назві курсу не є науковим ступенем чи посадою
        ("Економіка, фінанси. Іваненко І.", "Економіка, фінанси", "Іваненко І."),
        ("Іноземна мова, проф. спрямування. Іваненко І.", "Іноземна мова, проф. спрямування", "Іваненко І."),
        ("Економіка, мови. Іваненко І.", "Економіка, мови", "Іваненко І."),
        # подвійне прізвище
        ("Алгоритми, Іваненко-Петренко О.П.", "Алгоритми", "Іваненко-Петренко О.П."),
        ("Алгоритми, Іваненко-петренко О.", "Алгоритми", "Іваненко-петренко О."),
        # ступені й посади
        ("Тестовий курс, ст.викл. Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
        ("Тестовий курс, проф. Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
        ("Тестовий курс, д.е.н. Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
        ("Тестовий курс, доц. к.ф.-м.н. Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
    ],
)
def test_course_and_teacher_split_does_not_take_course_words_for_titles(cell, course, teacher):
    payload, _ = parse_one(course=cell)
    assert [c["name"] for c in payload["courses"]] == [course]
    assert payload["lessons"][0]["teacher"] == teacher


def test_very_long_course_cell_is_processed_quickly():
    """Квадратичний вираз на 24 000 знаків витрачав секунди на одну клітинку."""
    cell = "а. " * 8000
    started = time.monotonic()
    payload, _ = parse_one(course=cell)
    assert time.monotonic() - started < 2.0
    assert len(payload["courses"]) == 1 and len(payload["lessons"]) == 1


# ---------------------------------------------------------------------------------------------------------------
# Невідомі значення не зливають різні рядки
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "unknown",
    [dict(time="*"), dict(day="*"), dict(weeks="*")],
    ids=["time", "day", "weeks"],
)
def test_rows_with_the_same_unknown_value_are_not_merged(unknown):
    """Невідоме значення не доводить, що рядки однакові: кожен рядок — окремий запис зі своїм `Warning`."""
    rows = [row(**unknown), row(**{**unknown, "group": "1", "room": "1-101"})]
    payload, warnings = parse_schedule_xlsx(build_xlsx(rows))
    assert len(payload["lessons"]) == 2
    assert [w["code"] for w in warnings] == ["MISSING_FIELD", "MISSING_FIELD"]
    assert {w["recordIds"][0] for w in warnings} == {le["id"] for le in payload["lessons"]}
    assert {le["sourceLocation"] for le in payload["lessons"]} == {"Аркуш 1, рядок 11", "Аркуш 1, рядок 12"}


def test_rows_with_the_same_known_values_are_still_merged():
    payload, warnings = parse_schedule_xlsx(build_xlsx([row(), row()]))
    assert len(payload["lessons"]) == 1 and warnings == []


# ---------------------------------------------------------------------------------------------------------------
# Пошкоджений контейнер не виходить за межі ScheduleParseError
# ---------------------------------------------------------------------------------------------------------------


def zip_with_invalid_utf8_name(content: bytes) -> bytes:
    """Той самий ZIP, але в central directory ім'я першого запису позначено як UTF-8 (біт 0x800) із байтом 0xFF."""
    data = bytearray(content)
    start = bytes(data).index(b"PK\x01\x02")
    data[start + 9] |= 0x08  # прапорці загальної мети (2 байти): біт 11 — ім'я в UTF-8
    data[start + 46] = 0xFF
    return bytes(data)


def test_zip_with_invalid_utf8_name_is_a_file_error_not_an_exception():
    """`zipfile` кидає UnicodeDecodeError, коли ім'я не є коректним UTF-8: це помилка файлу, а не збій запиту."""
    broken = zip_with_invalid_utf8_name(build_xlsx([row()]))
    assert rejected(broken) == "FILE_PARSE_FAILED"
