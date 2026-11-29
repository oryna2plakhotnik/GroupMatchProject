"""Парсер розкладів DOCX (Епік 4, 4.0/4.7; `data-model.md` §6.3.1, `04-schedules-mapping.md` §6.2–6.3, §11).

БД не потрібна. Тести зафіксовано до реалізації `app/parsers/schedule_docx.py`: до цього вони падають на імпорті.
Головна перевірка тези «однакова структура — однакове оброблення»: `schedule_sample.docx` (інше написання даних) дає
той самий результат, що й `schedule_sample.xlsx`. Інтерфейс описано в `schedule_expectations.py`.
"""
import io
import logging
from collections import Counter

import docx
import pytest
from app.parsers.schedule_common import ScheduleParseError
from app.parsers.schedule_docx import parse_schedule_docx
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from conftest import fixture_bytes
from schedule_expectations import (
    DOCX_LOCATION_RE,
    assert_matches_expected,
    assert_payload_shape,
    expected_lesson_tuples,
    lesson_tuples,
)

SEMESTER_LINE = "Розклад занять на весняний семестр 2025-2026 н.р."
HEADER = ["День", "Час", "Дисципліна, викладач", "Група", "Тижні", "Аудиторія"]
COURSE = "Тестовий курс, Тестенко А.Б."


def fill(cell, text):
    """Текст клітинки: кожен рядок `text` — окремий абзац."""
    lines = str(text).split("\n")
    cell.text = lines[0]
    for line in lines[1:]:
        cell.add_paragraph(line)


def build_docx(
    rows, *, header=HEADER, paragraphs=(SEMESTER_LINE,), merge_days=(), merge=(), extra_table=False, before=None
) -> bytes:
    """Документ у пам'яті: абзаци шапки, (необов'язково) сторонні таблиці, таблиця розкладу, друга таблиця.

    `merge_days` — пари (перший, останній) індекс рядка таблиці (заголовок має індекс 0);
    `merge` — трійки (колонка з 0, перший, останній індекс рядка).
    """
    document = docx.Document()
    for text in paragraphs:
        document.add_paragraph(text)
    if before:
        stray = document.add_table(rows=len(before), cols=len(before[0]))
        for r, line in enumerate(before):
            for c, value in enumerate(line):
                stray.cell(r, c).text = value
    table = document.add_table(rows=1 + len(rows), cols=6)
    for c, text in enumerate(header):
        table.cell(0, c).text = text
    for r, line in enumerate(rows, start=1):
        for c, value in enumerate(line):
            if value is not None:
                fill(table.cell(r, c), value)
    for first, last in merge_days:
        table.cell(first, 0).merge(table.cell(last, 0))
    for col, first, last in merge:
        table.cell(first, col).merge(table.cell(last, col))
    if extra_table:
        second = document.add_table(rows=2, cols=3)
        contacts = (["Консультації", "[ДАТА] 12:00-13:00", "1-208"], ["Залік", "[ДАТА] 10:00-11:20", "1-208"])
        for r, line in enumerate(contacts):
            for c, value in enumerate(line):
                second.cell(r, c).text = value
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


def row(day="Понеділок", time="8.30-9.50", course=COURSE, group="1", weeks="2-11", room="1-101"):
    return (day, time, course, group, weeks, room)


def parse_one(**kwargs):
    return parse_schedule_docx(build_docx([row(**kwargs)]))


# ---------------------------------------------------------------------------------------------------------------
# Еталон
# ---------------------------------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def parsed():
    return parse_schedule_docx(fixture_bytes("schedule_sample.docx"))


def test_sample_matches_the_same_expected_json_as_xlsx(parsed):
    payload, warnings = parsed
    assert_matches_expected(payload, warnings)


def test_docx_and_xlsx_give_the_same_normalised_data(parsed):
    xlsx_payload, xlsx_warnings = parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    payload, warnings = parsed
    assert lesson_tuples(payload) == lesson_tuples(xlsx_payload) == expected_lesson_tuples()
    assert payload["periodEvidence"] == xlsx_payload["periodEvidence"]
    assert Counter(c["name"] for c in payload["courses"]) == Counter(c["name"] for c in xlsx_payload["courses"])
    assert warnings == xlsx_warnings == []


def test_payload_shape_and_locations(parsed):
    assert_payload_shape(parsed[0], DOCX_LOCATION_RE)


def test_vertically_merged_day_and_time_cells_are_applied_to_every_row(parsed):
    payload, _ = parsed
    assert payload["lessons"]
    for lesson in payload["lessons"]:
        assert lesson["day"] in range(1, 8)
        assert lesson["startTime"] and lesson["endTime"]


def test_second_table_and_text_outside_the_table_are_ignored():
    base, _ = parse_schedule_docx(build_docx([row()]))
    with_extra, warnings = parse_schedule_docx(
        build_docx([row()], extra_table=True, paragraphs=(SEMESTER_LINE, "Початок літньої сесії – [ДАТА]", "Підпис"))
    )
    assert lesson_tuples(with_extra) == lesson_tuples(base)
    assert warnings == []


def test_table_with_recognised_headers_is_chosen_among_several():
    payload, _ = parse_schedule_docx(build_docx([row()], before=[["Показник", "Значення"], ["Курс", "3"]]))
    assert len(payload["lessons"]) == 1
    assert payload["lessons"][0]["sourceLocation"] == "Таблиця 2, рядок 2"


def test_parser_does_not_log_document_content(caplog):
    with caplog.at_level(logging.DEBUG):
        parse_schedule_docx(fixture_bytes("schedule_sample.docx"))
    assert "ВИКЛАДАЧ" not in caplog.text
    assert "Рівняння" not in caplog.text


# ---------------------------------------------------------------------------------------------------------------
# Семестр і навчальний рік (абзаци перед таблицею)
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("line", "semester", "year"),
    [
        ("Розклад занять на осінній семестр 2026-2027 н.р.", "AUTUMN", 2026),
        ("Розклад  занять на осінній семестр 2026-2027н.р.", "AUTUMN", 2026),
        ("Розклад занять на весняний семестр 2025 - 2026 н. р.", "SPRING", 2025),
        ("Розклад занять на додатковий період весняного семестру 2025-2026 н. р.", "SUMMER", 2025),
    ],
)
def test_semester_rule_by_keywords(line, semester, year):
    payload, _ = parse_schedule_docx(build_docx([row()], paragraphs=(line,)))
    assert payload["periodEvidence"] == {"academicYearStart": year, "semester": semester}


def test_other_paragraphs_with_season_words_are_ignored():
    paragraphs = (
        "на осінній семестр 2026-2027 н.р.",
        "Початок весняного семестру – 18.01.2027",
        "Розклад занять на осінній семестр 2026-2027 н.р.",
    )
    payload, _ = parse_schedule_docx(build_docx([row()], paragraphs=paragraphs))
    assert payload["periodEvidence"]["semester"] == "AUTUMN"


@pytest.mark.parametrize("paragraphs", [(), ("Затверджую",), ("Розклад занять",)])
def test_unknown_semester_gives_null_and_period_unconfirmed(paragraphs):
    payload, warnings = parse_schedule_docx(build_docx([row()], paragraphs=paragraphs))
    assert payload["periodEvidence"]["semester"] is None
    assert [w["code"] for w in warnings] == ["PERIOD_UNCONFIRMED"]
    assert payload["lessons"]


def test_row_with_lesson_data_but_without_course_is_not_dropped_silently():
    payload, _ = parse_schedule_docx(build_docx([row(day="Вівторок"), row(course=None)]))
    assert len(payload["lessons"]) == 1
    assert [(r["code"], r["courseId"]) for r in payload["unresolvedRecords"]] == [("UNRESOLVED_MEMBERSHIP", None)]
    assert payload["unresolvedRecords"][0]["sourceLocation"] == "Таблиця 1, рядок 3"


def test_row_with_only_day_and_time_is_an_empty_slot_not_a_record():
    slot_only = ("Понеділок", "10.00-11.20", None, None, None, None)
    payload, _ = parse_schedule_docx(build_docx([row(), slot_only]))
    assert len(payload["lessons"]) == 1 and payload["unresolvedRecords"] == []


# ---------------------------------------------------------------------------------------------------------------
# Заголовки, об'єднання, клітинки з кількома рядками
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "header",
    [
        ["День", "Час", "Дисципліна, викладач", "Група", "Тижні", "Аудиторія"],
        ["", "Час", "Назва дисципліни, викладач", "Група №", "Тижні", "Ауд-ія"],
        ["", "час", "Дисципліна, викладач", "група", "тижні", "ауд-рія"],
        ["День", "Час", "Дисципліна, викладач", "Група", "Тижні", "Аудито-рія"],
        ["", "Час", "Дисципліна, викладач", "Група", "Тижні", "Ауди-я"],
    ],
)
def test_header_variants_are_recognised_by_word_start(header):
    payload, warnings = parse_schedule_docx(build_docx([row()], header=header))
    assert lesson_tuples(payload) == Counter(
        {("Тестовий курс", "PRACTICE", ("1",), 1, "08:30", "09:50", tuple(range(2, 12)), "1-101", "Тестенко А.Б."): 1}
    )
    assert warnings == []


def test_vmerge_applies_the_day_of_the_first_cell_to_following_rows():
    rows = [
        row(day="Середа", time="8.30-9.50"),
        row(day=None, time="10.00-11.20", group="2"),
        row(day=None, time="11.40-13.00", group="лекція"),
    ]
    payload, _ = parse_schedule_docx(build_docx(rows, merge_days=[(1, 3)]))
    assert [le["day"] for le in payload["lessons"]] == [3, 3, 3]


def test_vmerge_in_course_and_room_columns_applies_to_every_row_of_the_range():
    rows = [
        row(time="8.30-9.50", group="1"),
        row(time="10.00-11.20", course=None, group="2", room=None),
        row(time="11.40-13.00", course=None, group="3", room=None),
    ]
    payload, warnings = parse_schedule_docx(build_docx(rows, merge=[(2, 1, 3), (5, 1, 3)]))
    assert [c["name"] for c in payload["courses"]] == ["Тестовий курс"]
    assert [le["room"] for le in payload["lessons"]] == ["1-101"] * 3
    assert {le["teacher"] for le in payload["lessons"]} == {"Тестенко А.Б."}
    assert sorted(g["name"] for g in payload["groups"]) == ["1", "2", "3"]
    assert warnings == []


def test_group_cell_with_several_paragraphs_is_several_groups():
    payload, warnings = parse_one(group="А47\nА48\nА49\nА50")
    names = {g["id"]: g["name"] for g in payload["groups"]}
    assert len(payload["lessons"]) == 1
    assert sorted(names[g] for g in payload["lessons"][0]["groupRecordIds"]) == ["А47", "А48", "А49", "А50"]
    assert warnings == []


def test_group_cell_with_line_breaks_inside_one_paragraph_is_several_groups():
    document = docx.Document()
    document.add_paragraph(SEMESTER_LINE)
    table = document.add_table(rows=2, cols=6)
    for c, text in enumerate(HEADER):
        table.cell(0, c).text = text
    for c, value in enumerate(row(group="А47\nА48")):
        table.cell(1, c).text = value  # python-docx перетворює "\n" на <w:br/>
    out = io.BytesIO()
    document.save(out)
    payload, _ = parse_schedule_docx(out.getvalue())
    assert sorted(g["name"] for g in payload["groups"]) == ["А47", "А48"]


def test_comma_list_of_groups():
    payload, _ = parse_one(group="23,24")
    assert sorted(g["name"] for g in payload["groups"]) == ["23", "24"]
    assert len(payload["lessons"]) == 1 and len(payload["lessons"][0]["groupRecordIds"]) == 2


def test_weeks_cell_with_two_paragraphs_is_one_comma_list():
    payload, warnings = parse_one(weeks="4,5,6\n11")
    assert payload["lessons"][0]["weeks"] == [4, 5, 6, 11]
    assert warnings == []


# ---------------------------------------------------------------------------------------------------------------
# Нормалізація написання (день, час, тижні, група)
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "day"),
    [
        ("Понеділок", 1), ("ВІВТОРОК", 2), ("Середа", 3), ("ЧЕТВЕР", 4),
        ("П’ятниця", 5), ("п`ятниця", 5), ("П'ЯТНИЦЯ", 5), ("Субота", 6),
    ],
)
def test_day_names(text, day):
    payload, warnings = parse_one(day=text)
    assert payload["lessons"][0]["day"] == day
    assert warnings == []


@pytest.mark.parametrize("text", ["8.30-9.50", "08.30 – 09.50", "8:30 - 9:50", "8.30—9.50", " 8.30 -9.50 "])
def test_time_formats(text):
    payload, warnings = parse_one(time=text)
    assert (payload["lessons"][0]["startTime"], payload["lessons"][0]["endTime"]) == ("08:30", "09:50")
    assert warnings == []


@pytest.mark.parametrize("text", ["99.99-99-99", "8.30", "9.50-8.30"])
def test_unrecognised_time_is_null_with_warning(text):
    payload, warnings = parse_one(time=text)
    lesson = payload["lessons"][0]
    assert lesson["startTime"] is None and lesson["endTime"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert warnings[0]["recordIds"] == [lesson["id"]]


@pytest.mark.parametrize(
    ("text", "weeks"),
    [
        ("2-11", list(range(2, 12))),
        ("2 - 11", list(range(2, 12))),
        ("1-3, 10, 12", [1, 2, 3, 10, 12]),
        ("5", [5]),
        ("9,10", [9, 10]),
    ],
)
def test_weeks_formats(text, weeks):
    payload, warnings = parse_one(weeks=text)
    assert payload["lessons"][0]["weeks"] == weeks
    assert warnings == []


@pytest.mark.parametrize("text", ["1-13 (1)", "5-3", "1-31", "611", "abc"])
def test_unrecognised_weeks_are_null_with_warning(text):
    payload, warnings = parse_one(weeks=text)
    lesson = payload["lessons"][0]
    assert lesson["weeks"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert (lesson["day"], lesson["startTime"]) == (1, "08:30")


@pytest.mark.parametrize(
    ("label", "kind"),
    [("Лекція", "LECTURE"), ("Лекції", "LECTURE"), ("лекція", "LECTURE"), ("Семінар", "PRACTICE"), ("Пр.", "PRACTICE"),
     ("1гр.(с)", "PRACTICE"), ("1гр.(пр)", "PRACTICE"), ("пдгр.2", "PRACTICE"), ("А12", "PRACTICE"),
     ("63-А", "PRACTICE")],
)
def test_group_labels(label, kind):
    payload, warnings = parse_one(group=label)
    assert payload["lessons"][0]["type"] == kind
    assert warnings == []


def assert_unresolved_with_warning(payload, warnings, code):
    """Кожен unresolved-запис має `Warning` із тим самим кодом; у `message` немає сирого тексту клітинок."""
    assert [r["code"] for r in payload["unresolvedRecords"]] == [code]
    record = payload["unresolvedRecords"][0]
    expected_warning = (code, [record["id"]], record["sourceLocation"])
    assert [(w["code"], w["recordIds"], w["location"]) for w in warnings] == [expected_warning]
    for message in (record["message"], warnings[0]["message"]):
        assert message and "Тестовий курс" not in message and "Лабораторна" not in message


def test_empty_group_is_unresolved_membership_and_laboratory_is_unsupported():
    payload, warnings = parse_one(group=None)
    assert payload["lessons"] == []
    assert payload["unresolvedRecords"][0]["sourceLocation"] == "Таблиця 1, рядок 2"
    assert_unresolved_with_warning(payload, warnings, "UNRESOLVED_MEMBERSHIP")
    payload, warnings = parse_one(group="Лабораторна")
    assert_unresolved_with_warning(payload, warnings, "UNSUPPORTED_LESSON_MODEL")


@pytest.mark.parametrize(
    ("label", "name"),
    [
        ("1гр.(с)", "1"), ("2гр.(пр)", "2"), ("1(пр)", "1"), ("1гр. (пр)", "1"),
        ("пдгр.2", "пдгр.2"), ("Семінар", "Семінар"), ("1 гр.(с)", "1"), ("1гр.(c)", "1"), ("(с)", "(с)"),
    ],
)
def test_type_marker_is_removed_from_the_group_name(label, name):
    payload, _ = parse_one(group=label)
    assert [g["name"] for g in payload["groups"]] == [name]


def test_seminar_and_practical_of_one_group_are_one_group_record():
    rows = [row(group="1гр.(с)", weeks="2-11"), row(day="Вівторок", group="1гр.(пр)", weeks="3-12")]
    payload, _ = parse_schedule_docx(build_docx(rows))
    assert [g["name"] for g in payload["groups"]] == ["1"] and len(payload["lessons"]) == 2


@pytest.mark.parametrize("missing", ["Час", "Дисципліна, викладач", "Група"])
def test_header_without_a_required_column_is_not_recognised(missing):
    header = [h if h != missing else "Примітка" for h in HEADER]
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(build_docx([row()], header=header))
    assert exc.value.code == "FILE_PARSE_FAILED"


def test_identical_rows_are_one_lesson_and_contradictory_lectures_are_unresolved():
    rows = [row(group="1"), row(group="1"), row(group="лекція"), row(group="лекція")]
    payload, _ = parse_schedule_docx(build_docx(rows))
    assert len(payload["lessons"]) == 2
    payload, warnings = parse_schedule_docx(build_docx([row(group="лекція"), row(group="лекція", room="1-202")]))
    assert payload["lessons"] == []
    assert [r["code"] for r in payload["unresolvedRecords"]] == ["UNRESOLVED_MEMBERSHIP"] * 2
    assert len(warnings) == 2


def test_horizontal_merge_gridspan_is_not_supported():
    document = docx.Document()
    document.add_paragraph(SEMESTER_LINE)
    table = document.add_table(rows=2, cols=6)
    for c, text in enumerate(HEADER):
        table.cell(0, c).text = text
    for c, value in enumerate(row()):
        table.cell(1, c).text = value
    table.cell(1, 4).merge(table.cell(1, 5))  # gridSpan у рядку даних
    out = io.BytesIO()
    document.save(out)
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(out.getvalue())
    assert exc.value.code == "FILE_PARSE_FAILED"


@pytest.mark.parametrize(
    ("cell", "course"),
    [
        ("Тестовий курс, Тестенко А.Б.", "Тестовий курс"),
        ("Тестовий курс, доц. Тестенко А.Б.", "Тестовий курс"),
        ("Тестовий курс. Доц. Тестенко А.Б.", "Тестовий курс"),
        ("Тестовий   курс ,  Тестенко А.Б.", "Тестовий курс"),
    ],
)
def test_course_and_teacher_are_split(cell, course):
    payload, _ = parse_one(course=cell)
    assert [c["name"] for c in payload["courses"]] == [course]
    assert "Тестенко" in payload["lessons"][0]["teacher"]


# ---------------------------------------------------------------------------------------------------------------
# Помилки файлу та непідтримувані макети
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fixture", "code"),
    [
        ("schedule_docx_grid.docx", "FILE_PARSE_FAILED"),
        ("schedule_corrupted.docx", "FILE_PARSE_FAILED"),
        ("schedule_xml_entities.docx", "FILE_PARSE_FAILED"),
        ("schedule_oversized.docx", "IMPORT_LIMIT_EXCEEDED"),
        ("schedule_legacy.doc", "UNSUPPORTED_FILE_FORMAT"),
        ("schedule_sample.xlsx", "UNSUPPORTED_FILE_FORMAT"),
        ("inp_sample_2025_2026.pdf", "UNSUPPORTED_FILE_FORMAT"),
    ],
)
def test_negative_fixtures(fixture, code):
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(fixture_bytes(fixture))
    assert exc.value.code == code


@pytest.mark.parametrize("content", [b"", b"PK\x03\x04 not a docx", "Просто текст".encode(), b"%PDF-1.4"])
def test_not_a_docx_by_content(content):
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(content)
    assert exc.value.code in {"UNSUPPORTED_FILE_FORMAT", "FILE_PARSE_FAILED"}


def test_document_without_tables_is_not_recognised():
    document = docx.Document()
    document.add_paragraph(SEMESTER_LINE)
    document.add_paragraph("Просто текст без таблиці")
    out = io.BytesIO()
    document.save(out)
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(out.getvalue())
    assert exc.value.code == "FILE_PARSE_FAILED"


def test_header_without_lessons_is_not_recognised():
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(build_docx([]))
    assert exc.value.code == "FILE_PARSE_FAILED"


def test_nested_table_in_a_cell_is_not_supported():
    document = docx.Document()
    document.add_paragraph(SEMESTER_LINE)
    table = document.add_table(rows=2, cols=6)
    for c, text in enumerate(HEADER):
        table.cell(0, c).text = text
    for c, value in enumerate(row()):
        table.cell(1, c).text = value
    table.cell(1, 2).add_table(rows=1, cols=2)
    out = io.BytesIO()
    document.save(out)
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_docx(out.getvalue())
    assert exc.value.code == "FILE_PARSE_FAILED"
