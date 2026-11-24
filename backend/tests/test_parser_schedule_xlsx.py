"""Парсер розкладів XLSX (Епік 4, 4.0/4.1; `data-model.md` §6.3.1, `04-schedules-mapping.md` §6.2–6.3, §11).

БД не потрібна. Тести зафіксовано до реалізації `app/parsers/schedule_xlsx.py` і `schedule_common.py`: до цього вони
падають на імпорті. Інтерфейс описано в `schedule_expectations.py`.
"""
import io
import json
import logging
from collections import Counter

import openpyxl
import pytest
from app.parsers.schedule_common import ScheduleParseError
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from conftest import fixture_bytes
from schedule_expectations import (
    EXPECTED,
    XLSX_LOCATION_RE,
    assert_matches_expected,
    assert_payload_shape,
    expected_lesson_tuples,
    lesson_tuples,
)

SEMESTER_LINE = "Розклад занять на весняний семестр 2025-2026 н.р."
HEADER = ["День", "Час", "Дисципліна, викладач", "Група", "Тижні", "Аудиторія"]
COURSE = "Тестовий курс, Тестенко А.Б."


def build_xlsx(
    rows,
    *,
    header=HEADER,
    header_row=10,
    semester_line=SEMESTER_LINE,
    semester_cell="A8",
    merge_days=(),
    merge=(),
    extra=None,
) -> bytes:
    """Книга в пам'яті: шапка, рядок заголовків, рядки занять.

    `merge_days` — пари (перший, останній) рядок аркуша; `merge` — трійки (колонка з 1, перший, останній рядок).
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    if semester_line is not None:
        ws[semester_cell] = semester_line
    for col, text in enumerate(header, start=1):
        ws.cell(header_row, col, text)
    for offset, row in enumerate(rows, start=1):
        for col, value in enumerate(row, start=1):
            if value is not None:
                ws.cell(header_row + offset, col, value)
    for first, last in merge_days:
        ws.merge_cells(start_row=first, start_column=1, end_row=last, end_column=1)
    for col, first, last in merge:
        ws.merge_cells(start_row=first, start_column=col, end_row=last, end_column=col)
    for coordinate, value in (extra or {}).items():
        ws[coordinate] = value
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def row(day="Понеділок", time="8:30-9:50", course=COURSE, group="1", weeks="2-11", room="1-101"):
    return (day, time, course, group, weeks, room)


def parse_one(**kwargs):
    payload, warnings = parse_schedule_xlsx(build_xlsx([row(**kwargs)]))
    return payload, warnings


# ---------------------------------------------------------------------------------------------------------------
# Еталон
# ---------------------------------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def parsed():
    return parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))


def test_sample_matches_expected_ignoring_order_and_id(parsed):
    payload, warnings = parsed
    assert_matches_expected(payload, warnings)


def test_payload_shape_and_locations(parsed):
    assert_payload_shape(parsed[0], XLSX_LOCATION_RE)


def test_merged_day_and_time_cells_are_applied_to_every_row(parsed):
    payload, _ = parsed
    assert payload["lessons"]
    for lesson in payload["lessons"]:
        assert lesson["day"] in range(1, 8)
        assert lesson["startTime"] and lesson["endTime"] and lesson["startTime"] < lesson["endTime"]


def test_lecture_is_one_record_per_slot_without_groups(parsed):
    payload, _ = parsed
    lectures = [le for le in payload["lessons"] if le["type"] == "LECTURE"]
    assert lectures
    slots = Counter((le["courseId"], le["day"], le["startTime"]) for le in lectures)
    assert max(slots.values()) == 1
    assert all(le["groupRecordIds"] == [] for le in lectures)


def test_two_practicals_of_one_group_are_two_lessons_of_one_group_record(parsed):
    payload, _ = parsed
    course = next(c["id"] for c in payload["courses"] if c["name"] == "Рівняння математичної фізики")
    group = next(g["id"] for g in payload["groups"] if g["courseId"] == course and g["name"] == "1")
    lessons = [le for le in payload["lessons"] if le["groupRecordIds"] == [group]]
    assert len(lessons) == 2
    assert {(le["day"], le["startTime"]) for le in lessons} == {(1, "15:00"), (3, "10:00")}


def test_weeks_ranges_and_lists_keep_their_values(parsed):
    payload, _ = parsed
    weeks = [le["weeks"] for le in payload["lessons"]]
    assert all(w == sorted(set(w)) for w in weeks)
    assert any(w != list(range(w[0], w[-1] + 1)) for w in weeks), "у зразку є тижні зі списку з пропусками"


def test_group_names_of_the_sample(parsed):
    payload, _ = parsed
    groups = Counter(g["name"] for g in payload["groups"])
    assert set(groups) == {"1", "2"}


def test_parsing_twice_gives_same_data_but_new_ids():
    first, _ = parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    second, _ = parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    assert lesson_tuples(first) == lesson_tuples(second)
    assert {c["id"] for c in first["courses"]}.isdisjoint({c["id"] for c in second["courses"]})


def test_source_location_has_no_raw_text_and_no_teacher(parsed):
    dumped = json.dumps(parsed[0]["lessons"], ensure_ascii=False)
    assert "Аркуш 1, рядок" in dumped
    for lesson in parsed[0]["lessons"]:
        assert "ВИКЛАДАЧ" not in lesson["sourceLocation"]


def test_parser_does_not_log_document_content(caplog):
    with caplog.at_level(logging.DEBUG):
        parse_schedule_xlsx(fixture_bytes("schedule_sample.xlsx"))
    assert "ВИКЛАДАЧ" not in caplog.text
    assert "Рівняння" not in caplog.text


# ---------------------------------------------------------------------------------------------------------------
# Семестр і навчальний рік (шапка)
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fixture", "semester"),
    [
        ("schedule_sample.xlsx", "SPRING"),
        ("schedule_autumn.xlsx", "AUTUMN"),
        ("schedule_summer.xlsx", "SUMMER"),
    ],
)
def test_semester_from_header_line_in_fixtures(fixture, semester):
    payload, warnings = parse_schedule_xlsx(fixture_bytes(fixture))
    assert payload["periodEvidence"] == {"academicYearStart": 2025, "semester": semester}
    assert warnings == []
    assert lesson_tuples(payload) == expected_lesson_tuples()


@pytest.mark.parametrize(
    ("line", "semester", "year"),
    [
        ("Розклад занять на осінній семестр 2026-2027 н.р.", "AUTUMN", 2026),
        ("Розклад занять на осінній семестр 2026 - 2027 н.р.", "AUTUMN", 2026),
        ("РОЗКЛАД ЗАНЯТЬ НА ВЕСНЯНИЙ СЕМЕСТР 2024-2025 н.р.", "SPRING", 2024),
        ("Розклад занять на додатковий період весняного семестру 2024-2025 н.р.", "SUMMER", 2024),
        ("Розклад занять на додатковий період весняного семестру семестр 2023-2024 н.р.", "SUMMER", 2023),
        ("  Розклад   занять  на весняний семестр 2025-2026н.р.  ", "SPRING", 2025),
    ],
)
def test_semester_rule_by_keywords(line, semester, year):
    payload, _ = parse_schedule_xlsx(build_xlsx([row()], semester_line=line))
    assert payload["periodEvidence"] == {"academicYearStart": year, "semester": semester}


def test_wrong_year_in_header_does_not_block_and_is_only_informational():
    payload, warnings = parse_schedule_xlsx(
        build_xlsx([row()], semester_line="Розклад занять на осінній семестр 2025-2026 н.р.")
    )
    assert payload["periodEvidence"]["semester"] == "AUTUMN"
    assert warnings == []


def test_other_header_lines_with_season_words_are_ignored():
    wb_bytes = build_xlsx(
        [row()],
        semester_line="Розклад занять на осінній семестр 2026-2027 н.р.",
        extra={"A7": "Початок весняного семестру – 18.01.2027", "A9": "Літня сесія"},
    )
    payload, _ = parse_schedule_xlsx(wb_bytes)
    assert payload["periodEvidence"]["semester"] == "AUTUMN"


@pytest.mark.parametrize("line", [None, "Розклад занять", "Затверджую", "Курс 3, група 1"])
def test_unknown_semester_gives_null_and_period_unconfirmed(line):
    payload, warnings = parse_schedule_xlsx(build_xlsx([row()], semester_line=line))
    assert payload["periodEvidence"]["semester"] is None
    assert [w["code"] for w in warnings] == ["PERIOD_UNCONFIRMED"]
    assert payload["lessons"], "заняття не втрачаються, коли семестр невідомий"


# ---------------------------------------------------------------------------------------------------------------
# Заголовки та розташування таблиці
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("header_row", [3, 10, 25])
def test_header_row_is_found_by_text_not_by_position(header_row):
    payload, _ = parse_schedule_xlsx(build_xlsx([row()], header_row=header_row, semester_cell="A1"))
    assert len(payload["lessons"]) == 1
    assert payload["lessons"][0]["sourceLocation"] == f"Аркуш 1, рядок {header_row + 1}"


@pytest.mark.parametrize(
    "header",
    [
        ["День", "Час", "Дисципліна, викладач", "Група", "Тижні", "Аудиторія"],
        ["", "Час", "Назва дисципліни, викладач", "Група №", "Тижні", "Аудиторія"],
        ["день", "ЧАС", "дисципліна,викладач", "група", "тижні", "ауд-ія"],
        ["День ", " Час", "Дисципліна, викладач.", "Група", "Тижні", "Аудито-рія"],
        ["Ден.", "Час", "Дисц.,викладач", "Груп.", "Тиж.", "Ауд."],
    ],
)
def test_header_variants_are_recognised_by_word_start(header):
    payload, warnings = parse_schedule_xlsx(build_xlsx([row()], header=header))
    assert lesson_tuples(payload) == Counter(
        {("Тестовий курс", "PRACTICE", ("1",), 1, "08:30", "09:50", tuple(range(2, 12)), "1-101", "Тестенко А.Б."): 1}
    )
    assert warnings == []


def test_columns_are_defined_by_headers_not_by_order():
    header = ["Тижні", "Група", "Аудиторія", "Дисципліна, викладач", "Час", "День"]
    wb = openpyxl.Workbook()
    ws = wb.active
    ws["A8"] = SEMESTER_LINE
    for col, text in enumerate(header, start=1):
        ws.cell(10, col, text)
    for col, value in enumerate(["2-11", "1", "1-101", COURSE, "8:30-9:50", "Понеділок"], start=1):
        ws.cell(11, col, value)
    out = io.BytesIO()
    wb.save(out)
    payload, _ = parse_schedule_xlsx(out.getvalue())
    lesson = payload["lessons"][0]
    assert (lesson["day"], lesson["startTime"], lesson["weeks"][0], lesson["room"]) == (1, "08:30", 2, "1-101")


def test_first_sheet_without_template_is_skipped_for_the_sheet_with_header():
    wb = openpyxl.Workbook()
    wb.active.append(["Нічого", "тут", "немає"])
    ws = wb.create_sheet()
    ws["A1"] = SEMESTER_LINE
    for col, text in enumerate(HEADER, start=1):
        ws.cell(3, col, text)
    for col, value in enumerate(row(), start=1):
        ws.cell(4, col, value)
    out = io.BytesIO()
    wb.save(out)
    payload, _ = parse_schedule_xlsx(out.getvalue())
    assert len(payload["lessons"]) == 1
    assert payload["lessons"][0]["sourceLocation"] == "Аркуш 2, рядок 4"


@pytest.mark.parametrize("missing", ["Час", "Дисципліна, викладач", "Група"])
def test_header_without_a_required_column_is_not_recognised(missing):
    """Обов'язкові колонки: час, дисципліна/викладач, група."""
    header = [h if h != missing else "Примітка" for h in HEADER]
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(build_xlsx([row()], header=header))
    assert exc.value.code == "FILE_PARSE_FAILED"


def test_missing_room_column_gives_null_room_without_warning():
    header = ["День", "Час", "Дисципліна, викладач", "Група", "Тижні", "Примітка"]
    payload, warnings = parse_schedule_xlsx(build_xlsx([row()], header=header))
    assert payload["lessons"][0]["room"] is None
    assert warnings == []


@pytest.mark.parametrize(("missing", "field"), [("Тижні", "weeks"), ("День", "day")])
def test_missing_optional_column_gives_null_and_missing_field_warning(missing, field):
    header = [h if h != missing else "Примітка" for h in HEADER]
    payload, warnings = parse_schedule_xlsx(build_xlsx([row()], header=header))
    lesson = payload["lessons"][0]
    assert lesson[field] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert warnings[0]["recordIds"] == [lesson["id"]]


def test_horizontal_merge_below_the_header_is_not_supported():
    wb_bytes = build_xlsx([row(), row(day="Вівторок")])
    wb = openpyxl.load_workbook(io.BytesIO(wb_bytes))
    wb.active.merge_cells("C12:D12")
    out = io.BytesIO()
    wb.save(out)
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(out.getvalue())
    assert exc.value.code == "FILE_PARSE_FAILED"


def test_horizontal_merge_above_the_header_is_ignored():
    wb = openpyxl.load_workbook(io.BytesIO(build_xlsx([row()])))
    wb.active.merge_cells("A8:F8")
    out = io.BytesIO()
    wb.save(out)
    payload, warnings = parse_schedule_xlsx(out.getvalue())
    assert len(payload["lessons"]) == 1 and warnings == []


def test_data_outside_template_columns_is_ignored():
    base, _ = parse_schedule_xlsx(build_xlsx([row()]))
    with_extra, warnings = parse_schedule_xlsx(build_xlsx([row()], extra={"G11": "Примітка", "H12": 5}))
    assert lesson_tuples(with_extra) == lesson_tuples(base)
    assert warnings == []


def test_empty_slots_and_blank_rows_are_not_lessons():
    empty_slot = ("Понеділок", "10:00-11:20", None, None, None, None)
    rows = [row(), empty_slot, (None,) * 6, row(day="Вівторок")]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows))
    assert len(payload["lessons"]) == 2


def test_merged_course_and_room_cells_apply_to_every_row_of_the_range():
    rows = [
        row(time="8:30-9:50", group="1"),
        row(time="10:00-11:20", course=None, group="2", room=None),
        row(time="11:40-13:00", course=None, group="3", room=None),
    ]
    payload, warnings = parse_schedule_xlsx(build_xlsx(rows, merge=[(3, 11, 13), (6, 11, 13)]))
    assert [c["name"] for c in payload["courses"]] == ["Тестовий курс"]
    assert [le["room"] for le in payload["lessons"]] == ["1-101"] * 3
    assert {le["teacher"] for le in payload["lessons"]} == {"Тестенко А.Б."}
    assert sorted(g["name"] for g in payload["groups"]) == ["1", "2", "3"]
    assert warnings == []


@pytest.mark.parametrize(
    "orphan",
    [row(course=None), row(course="  ", group=None, room=None), row(course=None, group=None, weeks=None, room="1-101")],
)
def test_row_with_lesson_data_but_without_course_is_not_dropped_silently(orphan):
    """§14 п.2 епіку 4: записи без курсу входять в `unresolvedRecords` із `courseId = null`."""
    payload, warnings = parse_schedule_xlsx(build_xlsx([row(day="Вівторок"), orphan]))
    assert len(payload["lessons"]) == 1
    assert [(r["code"], r["courseId"]) for r in payload["unresolvedRecords"]] == [("UNRESOLVED_MEMBERSHIP", None)]
    assert payload["unresolvedRecords"][0]["sourceLocation"] == "Аркуш 1, рядок 12"
    assert_unresolved_with_warning(payload, warnings, "UNRESOLVED_MEMBERSHIP")


def test_row_with_only_day_and_time_is_an_empty_slot_not_a_record():
    slot_only = ("Понеділок", "10:00-11:20", None, None, None, None)
    payload, _ = parse_schedule_xlsx(build_xlsx([row(), slot_only]))
    assert len(payload["lessons"]) == 1 and payload["unresolvedRecords"] == []


def test_merged_day_cell_applies_to_all_rows_of_the_range():
    rows = [
        row(day="Середа", time="8:30-9:50"),
        row(day=None, time="10:00-11:20", group="2"),
        row(day=None, time="11:40-13:00", group="лекція"),
    ]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows, merge_days=[(11, 13)]))
    assert [le["day"] for le in payload["lessons"]] == [3, 3, 3]


# ---------------------------------------------------------------------------------------------------------------
# День
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "day"),
    [
        ("Понеділок", 1),
        ("ПОНЕДІЛОК", 1),
        ("понеділок ", 1),
        ("Вівторок", 2),
        ("Середа", 3),
        ("Четвер", 4),
        ("ЧЕТВЕР", 4),
        ("П'ятниця", 5),
        ("П’ятниця", 5),
        ("Пʼятниця", 5),
        ("П`ятниця", 5),
        ("п`ЯТНИЦЯ", 5),
        ("Пятниця", 5),
        ("Субота", 6),
        ("Неділя", 7),
        ("Пон", 1),
    ],
)
def test_day_names_with_case_and_apostrophe_variants(text, day):
    payload, warnings = parse_one(day=text)
    assert payload["lessons"][0]["day"] == day
    assert warnings == []


@pytest.mark.parametrize("text", ["Щоденно", "??", "5"])
def test_unrecognised_day_is_null_with_warning_not_a_guess(text):
    payload, warnings = parse_one(day=text)
    lesson = payload["lessons"][0]
    assert lesson["day"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert warnings[0]["recordIds"] == [lesson["id"]]
    assert warnings[0]["location"] == lesson["sourceLocation"]


# ---------------------------------------------------------------------------------------------------------------
# Час
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    ["8:30-9:50", "08:30-09:50", "8:30 - 9:50", "8.30-9.50", "08.30 – 09.50",
     "8:30—9:50", " 8:30 -9:50 ", 
     "8.30 - 9:50"],
)
def test_time_formats(text):
    payload, warnings = parse_one(time=text)
    lesson = payload["lessons"][0]
    assert (lesson["startTime"], lesson["endTime"]) == ("08:30", "09:50")
    assert warnings == []


@pytest.mark.parametrize("text", ["99.99-99-99", "8:30", "9:50-8:30", "8:30-8:30", "ранок", "25:00-26:00"])
def test_unrecognised_time_is_null_with_warning(text):
    payload, warnings = parse_one(time=text)
    lesson = payload["lessons"][0]
    assert lesson["startTime"] is None and lesson["endTime"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert lesson["day"] == 1 and lesson["weeks"], "решта запису зберігається"


# ---------------------------------------------------------------------------------------------------------------
# Тижні
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "weeks"),
    [
        ("2-11", list(range(2, 12))),
        ("2 - 11", list(range(2, 12))),
        ("2–11", list(range(2, 12))),
        (" 2-11 ", list(range(2, 12))),
        ("9,10", [9, 10]),
        ("9, 10", [9, 10]),
        ("1-3, 10, 12", [1, 2, 3, 10, 12]),
        ("1-3,5-6,9", [1, 2, 3, 5, 6, 9]),
        ("5", [5]),
        ("3-5,4-6", [3, 4, 5, 6]),
        ("1-30", list(range(1, 31))),
        ("1,2,3,4, 14", [1, 2, 3, 4, 14]),
        (7, [7]),
    ],
)
def test_weeks_formats(text, weeks):
    payload, warnings = parse_one(weeks=text)
    assert payload["lessons"][0]["weeks"] == weeks
    assert warnings == []


@pytest.mark.parametrize(
    "text",
    ["1-13 (1)", "1-13(1)", "5-3", "0-5", "1-31", "31", "611", "4,5,611", "abc", "2-", "-3", "2,,", "1;3", "все", None],
)
def test_unrecognised_weeks_are_null_with_warning_and_the_rest_is_kept(text):
    payload, warnings = parse_one(weeks=text)
    lesson = payload["lessons"][0]
    assert lesson["weeks"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert warnings[0]["recordIds"] == [lesson["id"]]
    assert (lesson["day"], lesson["startTime"], lesson["room"]) == (1, "08:30", "1-101")


@pytest.mark.parametrize(
    ("text", "weeks"),
    [
        ("4,5,6\n11", [4, 5, 6, 11]),
        ("2-5\n8-9", [2, 3, 4, 5, 8, 9]),
        ("2-4\n3-5\n", [2, 3, 4, 5]),
    ],
)
def test_weeks_cell_with_several_lines_is_one_comma_list(text, weeks):
    payload, warnings = parse_one(weeks=text)
    assert payload["lessons"][0]["weeks"] == weeks
    assert warnings == []


def test_weeks_cell_with_several_lines_and_an_unrecognised_part_is_unknown():
    payload, warnings = parse_one(weeks="2-5\nабв")
    assert payload["lessons"][0]["weeks"] is None
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]


def test_unrecognised_weeks_fixture():
    payload, warnings = parse_schedule_xlsx(fixture_bytes("schedule_unrecognized_weeks.xlsx"))
    assert_payload_shape(payload, XLSX_LOCATION_RE)
    unknown = [le for le in payload["lessons"] if le["weeks"] is None]
    assert len(unknown) == 2
    assert Counter(w["code"] for w in warnings) == {"MISSING_FIELD": 2}
    assert {rid for w in warnings for rid in w["recordIds"]} == {le["id"] for le in unknown}
    assert all(w["location"] for w in warnings)
    without_weeks = Counter(t[:6] + t[7:] for t in lesson_tuples(payload).elements())
    expected = Counter(t[:6] + t[7:] for t in expected_lesson_tuples().elements())
    assert without_weeks == expected, "решта даних не змінюється"
    assert payload["unresolvedRecords"] == []


# ---------------------------------------------------------------------------------------------------------------
# Група, тип заняття, курс і викладач
# ---------------------------------------------------------------------------------------------------------------


def groups_of(payload, lesson=0):
    names = {g["id"]: g["name"] for g in payload["groups"]}
    return sorted(names[g] for g in payload["lessons"][lesson]["groupRecordIds"])


@pytest.mark.parametrize("label", ["лекція", "Лекція", "ЛЕКЦІЯ", "лекції", "Лекції", " лекція "])
def test_lecture_labels(label):
    payload, warnings = parse_one(group=label)
    lesson = payload["lessons"][0]
    assert lesson["type"] == "LECTURE" and lesson["groupRecordIds"] == []
    assert payload["groups"] == [] and warnings == []


@pytest.mark.parametrize(
    ("label", "name"),
    [
        ("1", "1"), (1, "1"), ("2", "2"), ("А12", "А12"), ("А1", "А1"), ("63-А", "63-А"), ("21-СГ", "21-СГ"),
        ("пдгр.2", "пдгр.2"), ("пдгр. 3", "пдгр. 3"), ("Семінар", "Семінар"), ("Пр.", "Пр."), ("4*", "4*"),
        # маркер типу заняття знімається з назви групи (епік 4 §14 п.6)
        ("1гр.(с)", "1"), ("2гр.(пр)", "2"), ("1(пр)", "1"), ("1гр. (пр)", "1"), ("1гр(с)", "1"), ("3 (с)", "3"),
        ("1 гр.(с)", "1"), ("1гр.(c)", "1"), ("2(пp)", "2"), ("2 ( ПР )", "2"), ("4(Пр)", "4"), ("(с)", "(с)"),
    ],
)
def test_any_other_label_is_a_practical_group_named_by_the_label(label, name):
    payload, warnings = parse_one(group=label)
    lesson = payload["lessons"][0]
    assert lesson["type"] == "PRACTICE"
    assert groups_of(payload) == [name]
    assert warnings == []


@pytest.mark.parametrize(
    ("cell", "names"),
    [
        ("23,24", ["23", "24"]),
        ("23, 24", ["23", "24"]),
        ("А47\nА48\nА49\nА50", ["А47", "А48", "А49", "А50"]),
        ("А47,А48\nА49", ["А47", "А48", "А49"]),
    ],
)
def test_several_groups_in_one_cell_give_one_lesson_for_several_groups(cell, names):
    payload, warnings = parse_one(group=cell)
    assert len(payload["lessons"]) == 1
    assert groups_of(payload) == names
    assert sorted(g["name"] for g in payload["groups"]) == names
    assert warnings == []


def test_seminar_and_practical_labels_are_both_practical():
    rows = [row(group="1гр.(с)"), row(day="Вівторок", group="1гр.(пр)"), row(day="Середа", group="Семінар")]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows))
    assert {le["type"] for le in payload["lessons"]} == {"PRACTICE"}


def test_seminar_and_practical_of_one_group_are_two_lessons_of_one_group_record():
    """Одна група з двома обов'язковими заняттями, а не дві групи-альтернативи (НП-2)."""
    rows = [row(group="1гр.(с)", weeks="2-11"), row(day="Вівторок", group="1гр.(пр)", weeks="3-12")]
    payload, warnings = parse_schedule_xlsx(build_xlsx(rows))
    assert [g["name"] for g in payload["groups"]] == ["1"]
    assert len(payload["lessons"]) == 2
    assert {tuple(le["groupRecordIds"]) for le in payload["lessons"]} == {(payload["groups"][0]["id"],)}
    assert warnings == []


def test_same_group_label_in_one_course_is_one_group_record():
    rows = [row(group="1"), row(day="Вівторок", group="1"), row(day="Середа", group="2")]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows))
    assert Counter(g["name"] for g in payload["groups"]) == {"1": 1, "2": 1}


def test_same_group_label_in_different_courses_are_different_records():
    rows = [row(course="Курс А, Тестенко А.Б.", group="1"), row(course="Курс Б, Тестенко А.Б.", group="1")]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows))
    assert len(payload["groups"]) == 2
    assert len({g["courseId"] for g in payload["groups"]}) == 2


RAW_TEXTS = ("Тестовий курс", "Тестенко", "Лабораторна", "лаб. 1", "лекція")


def assert_unresolved_with_warning(payload, warnings, code):
    """Кожен unresolved-запис має `Warning` із тим самим кодом (US-05.1); у `message` немає сирого тексту клітинок."""
    assert [r["code"] for r in payload["unresolvedRecords"]] == [code]
    record = payload["unresolvedRecords"][0]
    expected_warning = (code, [record["id"]], record["sourceLocation"])
    assert [(w["code"], w["recordIds"], w["location"]) for w in warnings] == [expected_warning]
    for message in (record["message"], warnings[0]["message"]):
        assert message and not any(raw in message for raw in RAW_TEXTS)


@pytest.mark.parametrize("label", [None, "", "   "])
def test_empty_group_in_a_filled_slot_is_unresolved_membership(label):
    payload, warnings = parse_one(group=label)
    assert payload["lessons"] == []
    assert payload["unresolvedRecords"][0]["sourceLocation"] == "Аркуш 1, рядок 11"
    assert_unresolved_with_warning(payload, warnings, "UNRESOLVED_MEMBERSHIP")


@pytest.mark.parametrize("label", ["Лабораторна", "лаб. 1", "Лаб"])
def test_laboratory_marker_is_unsupported_lesson_model(label):
    payload, warnings = parse_one(group=label)
    assert payload["lessons"] == []
    assert_unresolved_with_warning(payload, warnings, "UNSUPPORTED_LESSON_MODEL")


def test_lecture_and_practical_label_in_one_cell_is_unresolved_membership():
    payload, warnings = parse_one(group="лекція\n1")
    assert payload["lessons"] == []
    assert_unresolved_with_warning(payload, warnings, "UNRESOLVED_MEMBERSHIP")


def test_identical_lecture_rows_are_one_lesson():
    """Ключ: тип + групи + день + початок + кінець + тижні + аудиторія; повторений рядок нічого не додає."""
    rows = [row(group="лекція"), row(group="Лекції"), row(group="лекція")]
    payload, warnings = parse_schedule_xlsx(build_xlsx(rows))
    assert len(payload["lessons"]) == 1 and payload["lessons"][0]["type"] == "LECTURE"
    assert warnings == [] and payload["unresolvedRecords"] == []


def test_identical_practical_rows_are_one_lesson():
    payload, warnings = parse_schedule_xlsx(build_xlsx([row(group="1"), row(group="1")]))
    assert len(payload["lessons"]) == 1 and warnings == []


@pytest.mark.parametrize("other", [dict(group="2"), dict(weeks="3-12"), dict(room="1-202")])
def test_practical_rows_differing_in_key_fields_are_separate_lessons(other):
    rows = [row(group="1"), row(**{"group": "1", **other})]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows))
    assert len(payload["lessons"]) == 2


@pytest.mark.parametrize("other", [dict(time="10:00-11:20"), dict(day="Вівторок")])
def test_lecture_rows_in_different_slots_are_separate_lessons(other):
    payload, _ = parse_schedule_xlsx(build_xlsx([row(group="лекція"), row(group="лекція", **other)]))
    assert len(payload["lessons"]) == 2


def test_lecture_rows_in_one_slot_with_disjoint_weeks_alternate():
    rows = [row(group="лекція", weeks="1-6", room="1-101"), row(group="лекція", weeks="7-12", room="1-202")]
    payload, warnings = parse_schedule_xlsx(build_xlsx(rows))
    assert [le["room"] for le in payload["lessons"]] == ["1-101", "1-202"] and warnings == []


@pytest.mark.parametrize(
    "other",
    [dict(weeks="3-12"), dict(room="1-202"), dict(weeks=None)],
    ids=["overlapping-weeks-differ", "room-differs-same-weeks", "weeks-unknown"],
)
def test_contradictory_lecture_rows_in_one_slot_are_both_unresolved(other):
    """Дві різні лекції одного слоту без чергування дали б хибну внутрішню накладку: обидва рядки нерозв'язані."""
    rows = [row(group="лекція"), row(group="лекція", **other)]
    payload, warnings = parse_schedule_xlsx(build_xlsx(rows))
    assert payload["lessons"] == []
    assert [r["code"] for r in payload["unresolvedRecords"]] == ["UNRESOLVED_MEMBERSHIP"] * 2
    assert {r["sourceLocation"] for r in payload["unresolvedRecords"]} == {"Аркуш 1, рядок 11", "Аркуш 1, рядок 12"}
    unresolved_ids = {r["id"] for r in payload["unresolvedRecords"]}
    assert all(set(w["recordIds"]) <= unresolved_ids for w in warnings), "Warning не посилається на зниклі заняття"


def test_laboratory_fixture():
    payload, _ = parse_schedule_xlsx(fixture_bytes("schedule_lab.xlsx"))
    assert_payload_shape(payload, XLSX_LOCATION_RE)
    assert [r["code"] for r in payload["unresolvedRecords"]] == ["UNSUPPORTED_LESSON_MODEL"]
    assert payload["unresolvedRecords"][0]["courseId"] in {c["id"] for c in payload["courses"]}
    actual = lesson_tuples(payload)
    expected = expected_lesson_tuples()
    assert sum(actual.values()) == sum(expected.values()) - 1
    assert not (actual - expected), "решта занять збігається з еталоном"


@pytest.mark.parametrize(
    ("cell", "course", "teacher"),
    [
        ("Тестовий курс, Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
        ("Тестовий курс,Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
        ("Тестовий курс, доц. Тестенко А.Б.", "Тестовий курс", "Тестенко"),
        ("Тестовий курс, к.ф.-м.н. Тестенко А.", "Тестовий курс", "Тестенко"),
        ("Тестовий курс. Доц. Тестенко А.Б.", "Тестовий курс", "Тестенко"),
        ("Тестовий   курс ,  Тестенко А.Б.", "Тестовий курс", "Тестенко А.Б."),
        ("Курс (Big Data), Тестенко А.Б.", "Курс (Big Data)", "Тестенко А.Б."),
        ("Курс: основи, частина 2, Тестенко А.Б.", "Курс: основи, частина 2", "Тестенко А.Б."),
    ],
)
def test_course_and_teacher_are_split(cell, course, teacher):
    payload, _ = parse_one(course=cell)
    assert [c["name"] for c in payload["courses"]] == [course]
    assert teacher in payload["lessons"][0]["teacher"]


def test_cell_without_teacher_is_the_course_name_and_teacher_is_null():
    payload, warnings = parse_one(course="Тестовий курс")
    assert [c["name"] for c in payload["courses"]] == ["Тестовий курс"]
    assert payload["lessons"][0]["teacher"] is None
    assert warnings == []


def test_courses_are_unique_by_normalised_name():
    rows = [row(course="Тестовий курс, Тестенко А.Б."), row(day="Вівторок", course="Тестовий   курс , Тестенко А.Б. ")]
    payload, _ = parse_schedule_xlsx(build_xlsx(rows))
    assert len(payload["courses"]) == 1
    assert len(payload["lessons"]) == 2


@pytest.mark.parametrize(
    ("room", "expected"),
    [("1-101", "1-101"), ("Дистанційно", "Дистанційно"), ("онлайн/1-208", "онлайн/1-208"), (None, None), ("  ", None)],
)
def test_room_is_kept_as_text(room, expected):
    payload, warnings = parse_one(room=room)
    assert payload["lessons"][0]["room"] == expected
    assert warnings == []


# ---------------------------------------------------------------------------------------------------------------
# Помилки файлу
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fixture", "code"),
    [
        ("schedule_not_a_template.xlsx", "FILE_PARSE_FAILED"),
        ("schedule_corrupted.xlsx", "FILE_PARSE_FAILED"),
        ("schedule_xml_entities.xlsx", "FILE_PARSE_FAILED"),
        ("schedule_oversized.xlsx", "IMPORT_LIMIT_EXCEEDED"),
        ("schedule_legacy.doc", "UNSUPPORTED_FILE_FORMAT"),
        ("schedule_sample.docx", "UNSUPPORTED_FILE_FORMAT"),
        ("inp_sample_2025_2026.pdf", "UNSUPPORTED_FILE_FORMAT"),
    ],
)
def test_negative_fixtures(fixture, code):
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(fixture_bytes(fixture))
    assert exc.value.code == code


@pytest.mark.parametrize("content", [b"", b"PK\x03\x04 not an xlsx", "Просто текст".encode(), b"%PDF-1.4"])
def test_not_an_xlsx_by_content(content):
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(content)
    assert exc.value.code in {"UNSUPPORTED_FILE_FORMAT", "FILE_PARSE_FAILED"}


def test_header_without_lessons_is_not_recognised():
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(build_xlsx([]))
    assert exc.value.code == "FILE_PARSE_FAILED"


def test_error_carries_code_without_document_text():
    with pytest.raises(ScheduleParseError) as exc:
        parse_schedule_xlsx(fixture_bytes("schedule_not_a_template.xlsx"))
    assert exc.value.code == "FILE_PARSE_FAILED"
    assert "Позиція" not in str(exc.value) and "Позиція" not in (exc.value.reason or "")


def test_expected_file_describes_the_sample():
    assert EXPECTED["counts"] == {"courses": 7, "groups": 11, "lessons": 21, "unresolvedRecords": 0, "warnings": 0}
