"""Демо-набір кнопки «Спробувати на демо-даних»: один ІНП (осінь 2026–2027) і три розклади (Епік 7, 7.3).

Файли `demo_*` — знеособлені, згенеровані одноразовим скриптом (`fixtures/README.md`). Тест без БД: розбирає їх
справжніми парсерами, зіставляє назви справжнім `match_kind`, будує знімок так, як це робить сервіс після підтвердження
студента (Генеративний ШІ — «Немає планових занять»), і запускає ядро аналізу. Він фіксує, які випадки демо показує:
відсутній тиждень, неточна назва, дисципліна без планових занять, лише лекція, одна неминуча накладка (лекція × лекція),
єдина сумісна група, незалежні альтернативи, часткове покриття.
"""

import uuid
from pathlib import Path
from typing import Any

import pytest
from analysis_examples import NeverExpires

from app.domain.analysis import analyze
from app.domain.analysis.model import AnalysisSnapshot, DisciplineSnapshot, GroupSnapshot, LessonSnapshot
from app.domain.matching import match_kind
from app.parsers.inp import parse_inp
from app.parsers.schedule_xlsx import parse_schedule_xlsx

FIXTURES = Path(__file__).resolve().parent / "fixtures"
INP = "demo_inp_autumn_2026_2027.pdf"
SCHEDULES = {
    "normative": "demo_schedule_normative.xlsx",
    "professional": "demo_schedule_professional.xlsx",
    "free_choice": "demo_schedule_free_choice.xlsx",
}

AN = "Аналіз даних"
TC = "Теорія керування"
TS = "Теорія систем та математичне моделювання"
PR = "Практика переддипломна"
AI = "Генеративний ШІ в розробці програмного забезпечення"
FM = "Основи фінансової математики / Basics of Financial Mathematics"
FM_SCHEDULE = "Основи фінансової математики/ Basics of Financial Mathematics"  # назва в розкладі: без пробілу перед «/»
LX = "Мова розмітки LaTeX"
EL = "Електроніка та цифрова електроніка"
AUTUMN_INP = {AN, TC, TS, PR, AI, FM, LX, EL}


@pytest.fixture(scope="module")
def inp() -> dict[str, Any]:
    return parse_inp((FIXTURES / INP).read_bytes())


@pytest.fixture(scope="module")
def schedules() -> dict[str, tuple[dict[str, Any], list[dict[str, Any]]]]:
    return {key: parse_schedule_xlsx((FIXTURES / name).read_bytes()) for key, name in SCHEDULES.items()}


def autumn(inp: dict[str, Any]) -> dict[str, str]:
    return {d["name"]: d["type"] for d in inp["disciplines"] if d["semester"] == "AUTUMN"}


def course_names(snapshot: dict[str, Any]) -> set[str]:
    return {c["name"] for c in snapshot["courses"]}


def lessons_of(snapshot: dict[str, Any], course: str, kind: str | None = None) -> list[dict[str, Any]]:
    course_id = next(c["id"] for c in snapshot["courses"] if c["name"] == course)
    return [x for x in snapshot["lessons"] if x["courseId"] == course_id and kind in (None, x["type"])]


# --- ІНП -------------------------------------------------------------------------------------------------------


def test_inp_has_eight_autumn_disciplines_of_all_three_types(inp):
    assert autumn(inp) == {
        AN: "MANDATORY",
        TC: "MANDATORY",
        TS: "MANDATORY",
        PR: "MANDATORY",
        AI: "ELECTIVE_PROFESSIONAL",
        FM: "ELECTIVE_PROFESSIONAL",
        LX: "ELECTIVE_PROFESSIONAL",
        EL: "ELECTIVE_FREE_CHOICE",
    }


def test_inp_has_other_semesters_like_a_real_plan(inp):
    semesters = {d["semester"] for d in inp["disciplines"]}
    assert {"AUTUMN", "SPRING", "SUMMER"} <= semesters
    assert 11 <= len(inp["disciplines"]) <= 14


# --- Розклади: структура ----------------------------------------------------------------------------------------


def test_every_schedule_is_autumn_2026_and_parses_without_unresolved_records(schedules):
    for key, (snapshot, _) in schedules.items():
        assert snapshot["periodEvidence"] == {"academicYearStart": 2026, "semester": "AUTUMN"}, key
        assert snapshot["unresolvedRecords"] == [], key


def test_schedules_are_split_by_discipline_type(schedules):
    assert {c.split(",")[0] for c in course_names(schedules["normative"][0])} == {AN, TC, TS, PR}
    assert course_names(schedules["professional"][0]) == {AI, FM_SCHEDULE, LX}
    assert course_names(schedules["free_choice"][0]) == {EL}


def test_no_real_teacher_names_only_placeholders(schedules):
    for key, (snapshot, _) in schedules.items():
        teachers = {x["teacher"] for x in snapshot["lessons"]}
        assert all(t is None or t.startswith("[ВИКЛАДАЧ ") for t in teachers), (key, teachers)
        assert all("[ВИКЛАДАЧ" not in c["name"] for c in snapshot["courses"]), key


# --- Випадки демо -----------------------------------------------------------------------------------------------


def test_missing_week_is_only_group_2_of_control_theory(schedules):
    snapshot, warnings = schedules["normative"]
    unknown = [x for x in snapshot["lessons"] if x["weeks"] is None]
    assert len(unknown) == 1 and unknown[0]["type"] == "PRACTICE"
    assert unknown[0]["courseId"] == next(c["id"] for c in snapshot["courses"] if c["name"] == TC)
    group = next(g for g in snapshot["groups"] if g["id"] in unknown[0]["groupRecordIds"])
    assert group["name"] == "2"
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    for key in ("professional", "free_choice"):
        assert schedules[key][1] == []


def test_control_theory_group_1_meets_every_week_1_to_14(schedules):
    snapshot, _ = schedules["normative"]
    tc_ids = {c["id"] for c in snapshot["courses"] if c["name"] == TC}
    group_1 = next(g for g in snapshot["groups"] if g["name"] == "1" and g["courseId"] in tc_ids)
    (practice,) = [x for x in snapshot["lessons"] if group_1["id"] in x["groupRecordIds"]]
    assert practice["weeks"] == list(range(1, 15))
    assert (practice["day"], practice["startTime"], practice["endTime"]) == (5, "18:00", "19:20")


def test_financial_mathematics_name_matches_only_approximately(inp, schedules):
    assert FM_SCHEDULE in course_names(schedules["professional"][0])
    assert match_kind(FM, FM_SCHEDULE) == "APPROXIMATE"


def test_all_other_names_match_exactly(inp, schedules):
    courses = [n.split(",")[0] for _, (s, _) in schedules.items() for n in course_names(s)]
    for name in AUTUMN_INP - {FM}:
        assert [c for c in courses if match_kind(name, c) == "EXACT"], name
    # Жодної випадкової схожості: кожна дисципліна має не більше одного кандидата, крім фін. математики
    for name in AUTUMN_INP:
        assert len([c for c in courses if match_kind(name, c)]) == 1, name


def test_generative_ai_is_parsed_with_six_groups_and_a_biweekly_thursday_lecture(schedules):
    snapshot, _ = schedules["professional"]
    ai_id = next(c["id"] for c in snapshot["courses"] if c["name"] == AI)
    groups = [g for g in snapshot["groups"] if g["courseId"] == ai_id]
    assert len(groups) == 6
    (lecture,) = lessons_of(snapshot, AI, "LECTURE")
    assert (lecture["day"], lecture["startTime"], lecture["endTime"]) == (4, "13:30", "14:50")
    assert lecture["weeks"] == [1, 2, 4, 6, 8, 10, 12, 14]


def test_electronics_has_only_a_lecture(schedules):
    snapshot, _ = schedules["free_choice"]
    assert snapshot["groups"] == []
    (lecture,) = lessons_of(snapshot, EL)
    assert lecture["type"] == "LECTURE"


def test_the_inevitable_pair_are_two_lectures_in_the_same_friday_slot(schedules):
    (latex,) = lessons_of(schedules["professional"][0], LX, "LECTURE")
    (finmath,) = lessons_of(schedules["professional"][0], FM_SCHEDULE, "LECTURE")
    assert (latex["day"], latex["startTime"], latex["endTime"]) == (5, "11:40", "13:00")
    assert (finmath["day"], finmath["startTime"], finmath["endTime"]) == (5, "11:40", "13:00")
    assert set(latex["weeks"]) & set(finmath["weeks"]) == {1, 2, 3, 4, 5, 6}


# --- Аналіз демо ------------------------------------------------------------------------------------------------


def _known(lesson: dict[str, Any]) -> bool:
    return None not in (lesson["day"], lesson["startTime"], lesson["endTime"], lesson["weeks"])


def build(inp, schedules, *, ai_has_no_classes: bool = True):
    """Знімок так, як його збирає сервіс після підтверджень студента: зіставлення, статуси груп і дисциплін."""
    ids = {}

    def uid(*parts: str) -> str:
        return ids.setdefault(parts, str(uuid.uuid4()))

    disciplines, groups, lessons = [], [], []
    names: dict[str, str] = {}
    courses = [(key, c) for key, (s, _) in schedules.items() for c in s["courses"]]
    for name in sorted(autumn(inp)):
        did = uid("discipline", name)
        names[did] = name
        found = [(k, c) for k, c in courses if match_kind(name, c["name"].split(",")[0])]
        if not found:
            disciplines.append(DisciplineSnapshot(did, "NOT_FOUND_IN_SCHEDULE", False))
            continue
        ((key, course),) = found
        snap = schedules[key][0]
        course_lessons = [x for x in snap["lessons"] if x["courseId"] == course["id"]]
        course_groups = [g for g in snap["groups"] if g["courseId"] == course["id"]]
        lectures = [x for x in course_lessons if x["type"] == "LECTURE"]
        group_status = {}
        for g in course_groups:
            practice = [x for x in course_lessons if x["type"] == "PRACTICE" and g["id"] in x["groupRecordIds"]]
            group_status[g["id"]] = "COMPLETE" if all(map(_known, practice + lectures)) else "UNCHECKED_MISSING_DATA"
        status = "NO_SCHEDULED_CLASSES" if name == AI and ai_has_no_classes else "CONFIRMED"
        disciplines.append(
            DisciplineSnapshot(
                did,
                status,
                status == "NO_SCHEDULED_CLASSES" or (bool(group_status) and set(group_status.values()) == {"COMPLETE"}),
            )
        )
        for x in course_lessons:
            lessons.append(
                LessonSnapshot(
                    uid("lesson", x["id"]),
                    did,
                    x["type"],
                    tuple(uid("group", gid) for gid in x["groupRecordIds"]),
                    x["day"],
                    x["startTime"],
                    x["endTime"],
                    tuple(x["weeks"]) if x["weeks"] is not None else None,
                    "PLACEABLE" if _known(x) else "UNPLACED",
                )
            )
        for g in course_groups:
            own = [
                uid("lesson", x["id"])
                for x in course_lessons
                if x["type"] == "PRACTICE" and g["id"] in x["groupRecordIds"]
            ]
            shared = [uid("lesson", x["id"]) for x in lectures]
            groups.append(GroupSnapshot(uid("group", g["id"]), did, group_status[g["id"]], tuple(own + shared)))
            names[uid("group", g["id"])] = f"{name}#{g['name']}"
    return AnalysisSnapshot(tuple(disciplines), tuple(groups), tuple(lessons)), names


@pytest.fixture(scope="module")
def result(inp, schedules):
    snapshot, names = build(inp, schedules)
    return analyze(snapshot, "VERIFIED_SUBSET", NeverExpires()), names, snapshot  # type: ignore[arg-type]


def group_compat(result, names) -> dict[str, str]:
    return {names[g.group_id]: g.compatibility for g in result.group_categories}


def test_no_common_solution_and_partial_coverage(result):
    res, _, _ = result
    assert res.outcome == "NO_COMPATIBLE_SOLUTION"
    assert res.coverage == "PARTIAL"
    assert res.registration_guide == []  # орієнтири запису без спільного рішення не формуються
    assert "NO_SOLUTION_IN_SCOPE" in {w.code for w in res.warnings}


def test_exactly_one_inevitable_overlap_and_it_is_lecture_on_lecture(result):
    res, _, snapshot = result
    inevitable = [o for o in res.calendar_overlaps if o.is_inevitable is True]
    assert len(inevitable) == 1
    assert inevitable[0].proof_scope == "VERIFIED_SUBSET"
    by_id = {x.id: x for x in snapshot.lessons}
    assert {by_id[i].type for i in inevitable[0].lesson_ids} == {"LECTURE"}
    window = (inevitable[0].day, inevitable[0].overlap_start_time, inevitable[0].overlap_end_time)
    assert window == (5, "11:40", "13:00")
    assert inevitable[0].weeks == [1, 2, 3, 4, 5, 6]


def test_analysis_of_data_needs_group_two_because_of_the_generative_ai_lecture(result):
    res, names, _ = result
    compat = group_compat(res, names)
    assert compat[f"{AN}#1"] == "NOT_FEASIBLE"
    assert compat[f"{AN}#2"] == "FEASIBLE"


def test_theory_of_systems_has_one_feasible_group(result):
    res, names, _ = result
    compat = group_compat(res, names)
    assert (compat[f"{TS}#1"], compat[f"{TS}#2"]) == ("FEASIBLE", "NOT_FEASIBLE")


def test_latex_and_financial_mathematics_have_no_conflict_free_group_because_of_the_inevitable_lectures(result):
    """Накладка двох лекцій не залежить від вибору групи, тож жодна група LaTeX і єдина група фін. математики не вільна
    від накладок (П-1: обов'язкові заняття цільової групи, зокрема лекція, не конфліктують з рештою вибору)."""
    res, names, _ = result
    compat = group_compat(res, names)
    assert (compat[f"{LX}#1"], compat[f"{LX}#2"]) == ("NOT_FEASIBLE", "NOT_FEASIBLE")
    assert compat[f"{FM}#1"] == "NOT_FEASIBLE"
    categories = {names[d.discipline_id]: d.category for d in res.discipline_analysis}
    assert categories[LX] == categories[FM] == "NO_CONFLICT_FREE_GROUP"


def test_other_disciplines_keep_a_feasible_group(result):
    res, names, _ = result
    qualification = {names[d.discipline_id]: d.qualification for d in res.discipline_analysis}
    assert qualification[AN] == qualification[TS] == qualification[TC] == "ONLY_VERIFIED_OPTION"
    assert qualification[AI] == "NO_GROUP_CHOICE"
    assert qualification[EL] == "UNVERIFIED"


def test_pre_diploma_practice_has_independent_alternatives(result):
    res, names, _ = result
    compat = group_compat(res, names)
    assert (compat[f"{PR}#1"], compat[f"{PR}#2"]) == ("FEASIBLE", "FEASIBLE")
    category = next(d.category for d in res.discipline_analysis if names.get(d.discipline_id) == PR)
    assert category == "INDEPENDENT"


def test_control_theory_group_with_unknown_weeks_is_unchecked(result):
    res, names, _ = result
    compat = group_compat(res, names)
    assert compat[f"{TC}#2"] == "UNCHECKED"
    assert compat[f"{TC}#1"] != "UNCHECKED"


def test_without_the_no_classes_mark_generative_ai_would_be_a_normal_discipline(inp, schedules):
    """Позначка — крок сценарію демо: без неї Gen AI має групи й вибір, тож перша група Аналізу даних змінюється."""
    snapshot, names = build(inp, schedules, ai_has_no_classes=False)
    res = analyze(snapshot, "VERIFIED_SUBSET", NeverExpires())  # type: ignore[arg-type]
    ai_disciplines = [d for d in res.discipline_analysis if names.get(d.discipline_id) == AI]
    assert ai_disciplines and ai_disciplines[0].qualification != "NO_GROUP_CHOICE"
