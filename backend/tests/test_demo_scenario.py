"""Демо-набір кнопки «Спробувати на демо-даних»: один ІНП (осінь 2026–2027) і три розклади (Епік 7, 7.3).

Файли `demo_*` — знеособлені, згенеровані одноразовим скриптом (`fixtures/README.md`). Тест без БД: розбирає їх
справжніми парсерами, будує знімок справжніми `build_effective_input` і `build_snapshot` після підтверджень студента
(зіставлення й групи) і запускає ядро аналізу. Він фіксує, які випадки демо показує: відсутній тиждень, неточна назва,
дисципліна, якої немає в розкладах (Генеративний ШІ), лише лекція, рівно дві накладки в календарі — одна неминуча
(єдині групи Практики й Фін. математики) і одна, якої можна уникнути, — єдина сумісна група, незалежні альтернативи,
часткове покриття.
Кожна дисципліна розкладена в один день: лекція, потім практичні груп.
"""

import itertools
import json
import random
import re
import uuid
import zipfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pdfplumber
import pytest
from analysis_examples import NeverExpires

from app.domain.analysis import analyze
from app.domain.analysis.model import AnalysisResult, AnalysisSnapshot
from app.domain.effective import SourceFile, build_effective_input
from app.domain.matching import match_kind
from app.parsers.inp import parse_inp
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from app.schemas.workspace import WorkspaceChanges
from app.services.analysis import build_snapshot

FIXTURES = Path(__file__).resolve().parent / "fixtures"
INP = "demo_inp_autumn_2026_2027.pdf"
SCHEDULES = {
    "normative": "demo_schedule_normative.xlsx",
    "professional": "demo_schedule_professional.xlsx",
    "free_choice": "demo_schedule_free_choice.xlsx",
}

TC = "Теорія керування"
TS = "Теорія систем та математичне моделювання"
PR = "Практика переддипломна"
AI = "Генеративний ШІ в розробці програмного забезпечення"
FM = "Основи фінансової математики / Basics of Financial Mathematics"
FM_SCHEDULE = "Основи фінансової математики/ Basics of Financial Mathematics"  # назва в розкладі: без пробілу перед «/»
LX = "Мова розмітки LaTeX"
EL = "Електроніка та цифрова електроніка"
AUTUMN_INP = {TC, TS, PR, AI, FM, LX, EL}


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


def test_inp_has_seven_autumn_disciplines_of_all_three_types(inp):
    assert autumn(inp) == {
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
    assert len(inp["disciplines"]) == 11
    by_semester = Counter(d["semester"] for d in inp["disciplines"])
    assert (by_semester["AUTUMN"], by_semester["SPRING"], by_semester["SUMMER"]) == (7, 3, 1)


# --- Розклади: структура ----------------------------------------------------------------------------------------


def test_every_schedule_is_autumn_2026_and_parses_without_unresolved_records(schedules):
    for key, (snapshot, _) in schedules.items():
        assert snapshot["periodEvidence"] == {"academicYearStart": 2026, "semester": "AUTUMN"}, key
        assert snapshot["unresolvedRecords"] == [], key


def test_schedules_are_split_by_discipline_type(schedules):
    assert course_names(schedules["normative"][0]) == {TC, TS, PR}
    assert course_names(schedules["professional"][0]) == {FM_SCHEDULE, LX}
    assert course_names(schedules["free_choice"][0]) == {EL}


def test_no_real_teacher_names_only_placeholders(schedules):
    for key, (snapshot, _) in schedules.items():
        teachers = {x["teacher"] for x in snapshot["lessons"]}
        assert all(t is None or t.startswith("[ВИКЛАДАЧ ") for t in teachers), (key, teachers)
        assert all("[ВИКЛАДАЧ" not in c["name"] for c in snapshot["courses"]), key


def test_demo_files_carry_no_personal_data_or_author_metadata():
    """Скрипта генерації в репозиторії немає: перегенерація файлів не має принести ПІБ чи автора."""
    with pdfplumber.open(FIXTURES / INP) as pdf:
        text = "\n".join(page.extract_text() or "" for page in pdf.pages)
        metadata = pdf.metadata
    assert "[ПІБ СТУДЕНТА]" in text and "[ДАТА]" in text
    assert not metadata["Author"] and not metadata["Creator"] and not metadata["Producer"]
    for name in SCHEDULES.values():
        core = zipfile.ZipFile(FIXTURES / name).read("docProps/core.xml").decode()
        assert "creator" not in core and "lastModifiedBy" not in core, name


# --- Випадки демо -----------------------------------------------------------------------------------------------


def test_missing_week_is_only_group_2_of_control_theory(schedules):
    snapshot, warnings = schedules["normative"]
    unknown = [x for x in snapshot["lessons"] if x["weeks"] is None]
    assert len(unknown) == 1 and unknown[0]["type"] == "PRACTICE"
    assert unknown[0]["courseId"] == next(c["id"] for c in snapshot["courses"] if c["name"] == TC)
    group = next(g for g in snapshot["groups"] if g["id"] in unknown[0]["groupRecordIds"])
    assert group["name"] == "2"
    assert [w["code"] for w in warnings] == ["MISSING_FIELD"]
    assert (unknown[0]["day"], unknown[0]["startTime"], unknown[0]["endTime"]) == (3, "13:30", "14:50")
    for key in ("professional", "free_choice"):
        assert schedules[key][1] == []


def test_control_theory_group_1_meets_every_week_1_to_14(schedules):
    snapshot, _ = schedules["normative"]
    tc_ids = {c["id"] for c in snapshot["courses"] if c["name"] == TC}
    group_1 = next(g for g in snapshot["groups"] if g["name"] == "1" and g["courseId"] in tc_ids)
    (practice,) = [x for x in snapshot["lessons"] if group_1["id"] in x["groupRecordIds"]]
    assert practice["weeks"] == list(range(1, 15))
    assert (practice["day"], practice["startTime"], practice["endTime"]) == (3, "11:40", "13:00")


def test_financial_mathematics_name_matches_only_approximately(schedules):
    assert FM_SCHEDULE in course_names(schedules["professional"][0])
    assert match_kind(FM, FM_SCHEDULE) == "APPROXIMATE"


def test_generative_ai_is_in_no_schedule(schedules):
    courses = [n for _, (snap, _) in schedules.items() for n in course_names(snap)]
    assert [c for c in courses if match_kind(AI, c)] == []


def test_every_discipline_except_generative_ai_has_exactly_one_candidate_and_only_finmath_is_approximate(schedules):
    courses = [n for _, (snap, _) in schedules.items() for n in course_names(snap)]
    for name in AUTUMN_INP - {AI}:
        candidates = [c for c in courses if match_kind(name, c)]
        assert len(candidates) == 1, name  # жодної випадкової схожості
        assert match_kind(name, candidates[0]) == ("APPROXIMATE" if name == FM else "EXACT"), name


def test_electronics_has_only_a_lecture(schedules):
    snapshot, _ = schedules["free_choice"]
    assert snapshot["groups"] == []
    (lecture,) = lessons_of(snapshot, EL)
    assert lecture["type"] == "LECTURE"


def test_pre_diploma_practice_has_a_single_group_with_one_tuesday_practice(schedules):
    snapshot, _ = schedules["normative"]
    pr_id = next(c["id"] for c in snapshot["courses"] if c["name"] == PR)
    assert [g["name"] for g in snapshot["groups"] if g["courseId"] == pr_id] == ["1"]
    (practice,) = lessons_of(snapshot, PR)
    assert (practice["day"], practice["startTime"], practice["endTime"]) == (2, "11:40", "13:00")
    assert practice["weeks"] == list(range(1, 15))  # з першого тижня, як і практичне Фін. математики


def test_every_discipline_has_its_lecture_before_its_practices_in_the_week(schedules):
    for snapshot, _ in schedules.values():
        for course in snapshot["courses"]:
            lessons = [x for x in snapshot["lessons"] if x["courseId"] == course["id"]]
            lectures = [(x["day"], x["startTime"]) for x in lessons if x["type"] == "LECTURE"]
            practices = [(x["day"], x["startTime"]) for x in lessons if x["type"] == "PRACTICE"]
            if lectures and practices:
                assert max(lectures) < min(practices), course["name"]


def test_latex_has_a_friday_lecture_and_a_single_practice_group_after_it(schedules):
    snapshot, _ = schedules["professional"]
    lx_id = next(c["id"] for c in snapshot["courses"] if c["name"] == LX)
    assert [g["name"] for g in snapshot["groups"] if g["courseId"] == lx_id] == ["1"]
    (lecture,) = lessons_of(snapshot, LX, "LECTURE")
    assert (lecture["day"], lecture["startTime"], lecture["endTime"]) == (5, "11:40", "13:00")
    assert lecture["weeks"] == list(range(1, 7))
    (practice,) = lessons_of(snapshot, LX, "PRACTICE")
    assert (practice["day"], practice["startTime"], practice["endTime"]) == (5, "13:30", "14:50")
    assert practice["weeks"] == list(range(1, 15))


def test_group_slots_of_one_discipline_do_not_overlap_each_other(schedules):
    """Практичні різних груп однієї дисципліни йдуть одна за одною: «Альтернатив» у календарі немає."""
    for snapshot, _ in schedules.values():
        for course in snapshot["courses"]:
            slots = sorted(
                (x["startTime"], x["endTime"])
                for x in snapshot["lessons"]
                if x["courseId"] == course["id"] and x["type"] == "PRACTICE"
            )
            assert all(a[1] <= b[0] for a, b in itertools.pairwise(slots)), course["name"]


def test_the_inevitable_pair_are_the_only_groups_of_two_disciplines_in_the_same_tuesday_slot(schedules):
    (practice,) = lessons_of(schedules["normative"][0], PR)
    (finmath,) = lessons_of(schedules["professional"][0], FM_SCHEDULE, "PRACTICE")
    for lesson in (practice, finmath):
        assert (lesson["day"], lesson["startTime"], lesson["endTime"]) == (2, "11:40", "13:00")
    assert set(practice["weeks"]) & set(finmath["weeks"]) == set(range(1, 12))


def test_financial_mathematics_lecture_is_on_tuesday_before_its_practice(schedules):
    (lecture,) = lessons_of(schedules["professional"][0], FM_SCHEDULE, "LECTURE")
    assert (lecture["day"], lecture["startTime"], lecture["endTime"]) == (2, "10:00", "11:20")


def test_control_theory_is_on_wednesday(schedules):
    snapshot, _ = schedules["normative"]
    (lecture,) = lessons_of(snapshot, TC, "LECTURE")
    assert (lecture["day"], lecture["startTime"], lecture["endTime"]) == (3, "10:00", "11:20")
    slots = sorted((x["startTime"], x["endTime"]) for x in lessons_of(snapshot, TC, "PRACTICE"))
    assert slots == [("11:40", "13:00"), ("13:30", "14:50")]


# --- Аналіз демо ------------------------------------------------------------------------------------------------


UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def reseed_ids(seed: int, *payloads: dict[str, Any]) -> list[dict[str, Any]]:
    """Підміняє всі UUID знімків детермінованими, але з іншим порядком: у життєвому циклі їх видає парсер випадково.
    Один генератор на всі знімки, щоб id різних файлів не збіглися."""
    rng = random.Random(seed)
    ids: dict[str, str] = {}

    def new_id(match: re.Match[str]) -> str:
        return ids.setdefault(match.group(), str(uuid.UUID(int=rng.getrandbits(128), version=4)))

    return [json.loads(UUID_RE.sub(new_id, json.dumps(p, ensure_ascii=False))) for p in payloads]


@dataclass(frozen=True)
class Analysed:
    result: AnalysisResult
    names: dict[str, str]  # id дисципліни → назва, id групи → «назва#група»
    snapshot: AnalysisSnapshot


def analyse(inp_payload: dict[str, Any], schedule_payloads: list[dict[str, Any]]) -> Analysed:
    """Справжній конвеєр без БД: ефективний набір → підтвердження студента (зіставлення, групи) → знімок → ядро."""
    files = [SourceFile("inp", 1, "INP", "PROCESSED", inp_payload, 1)] + [
        SourceFile(f"schedule-{n}", 1, "SCHEDULE", "PROCESSED", payload, n)
        for n, payload in enumerate(schedule_payloads, start=1)
    ]
    first = build_effective_input("AUTUMN", 14, files, WorkspaceChanges(plan_list_confirmed=True))
    mappings = [
        {"disciplineId": c.discipline_id, "courseRecordIds": list(c.course_record_ids)}
        for c in first.mapping_candidates
    ]
    unconfirmed = build_effective_input(
        "AUTUMN",
        14,
        files,
        WorkspaceChanges(plan_list_confirmed=True, mappings=mappings),  # type: ignore[arg-type]
    )
    effective = build_effective_input(
        "AUTUMN",
        14,
        files,
        WorkspaceChanges(
            plan_list_confirmed=True,
            mappings=mappings,  # type: ignore[arg-type]
            confirmed_group_ids=[g.id for g in unconfirmed.groups],
        ),
    )
    names = {d.id: d.name for d in effective.disciplines}
    names.update({g.id: f"{names[g.discipline_id]}#{g.name}" for g in effective.groups})
    snapshot = build_snapshot(effective)
    return Analysed(analyze(snapshot, "VERIFIED_SUBSET", NeverExpires()), names, snapshot)


@pytest.fixture(scope="module")
def result(inp, schedules):
    run = analyse(inp, [payload for payload, _ in schedules.values()])
    return run.result, run.names, run.snapshot


def group_compat(result: AnalysisResult, names: dict[str, str]) -> dict[str, str]:
    return {names[g.group_id]: g.compatibility for g in result.group_categories}


def test_no_common_solution_and_partial_coverage(result):
    res, _, _ = result
    assert res.outcome == "NO_COMPATIBLE_SOLUTION"
    assert res.coverage == "PARTIAL"
    assert res.registration_guide == []  # орієнтири запису без спільного рішення не формуються
    assert "NO_SOLUTION_IN_SCOPE" in {w.code for w in res.warnings}


def test_exactly_two_overlaps_one_inevitable_and_one_avoidable_for_different_disciplines(result):
    res, names, snapshot = result
    overlaps = res.calendar_overlaps
    assert sorted(str(o.is_inevitable) for o in overlaps) == ["False", "True"]
    by_id = {x.id: x for x in snapshot.lessons}
    pair = lambda o: {names[by_id[i].discipline_id] for i in o.lesson_ids}  # noqa: E731
    (inevitable,) = [o for o in overlaps if o.is_inevitable is True]
    (avoidable,) = [o for o in overlaps if o.is_inevitable is False]
    assert pair(inevitable) == {PR, FM}
    assert pair(avoidable) == {TS, LX}  # накладка саме різних дисциплін, а не груп однієї


def test_the_inevitable_overlap_is_the_only_groups_practices_and_proven_for_the_verified_subset(result):
    res, _, snapshot = result
    (inevitable,) = [o for o in res.calendar_overlaps if o.is_inevitable is True]
    assert inevitable.proof_scope == "VERIFIED_SUBSET"
    by_id = {x.id: x for x in snapshot.lessons}
    assert {by_id[i].type for i in inevitable.lesson_ids} == {"PRACTICE"}
    assert (inevitable.day, inevitable.overlap_start_time, inevitable.overlap_end_time) == (2, "11:40", "13:00")
    assert inevitable.weeks == list(range(1, 12))


def test_theory_of_systems_has_three_groups_one_of_them_covered_by_the_latex_lecture(schedules):
    snapshot, _ = schedules["normative"]
    ts_id = next(c["id"] for c in snapshot["courses"] if c["name"] == TS)
    assert sorted(g["name"] for g in snapshot["groups"] if g["courseId"] == ts_id) == ["1", "2", "3"]
    slots = sorted((x["day"], x["startTime"], x["endTime"]) for x in lessons_of(snapshot, TS, "PRACTICE"))
    assert slots == [(5, "10:00", "11:20"), (5, "11:40", "13:00"), (5, "15:00", "16:20")]


def test_theory_of_systems_has_independent_alternatives_and_latex_has_its_only_group(result):
    """Група 2 ТСтаММ (пт 11:40) накрита лекцією LaTeX; групи 1 і 3 допустимі й не залежать від решти (`Альт. є`).
    Єдина група LaTeX вільна від накладок."""
    res, names, _ = result
    compat = group_compat(res, names)
    assert (compat[f"{TS}#1"], compat[f"{TS}#2"], compat[f"{TS}#3"]) == ("FEASIBLE", "NOT_FEASIBLE", "FEASIBLE")
    assert compat[f"{LX}#1"] == "FEASIBLE"
    categories = {names[d.discipline_id]: d.category for d in res.discipline_analysis}
    qualification = {names[d.discipline_id]: d.qualification for d in res.discipline_analysis}
    assert categories[TS] == "INDEPENDENT"
    assert qualification[LX] == "ONLY_VERIFIED_OPTION"


def test_the_avoidable_overlap_is_a_group_of_theory_of_systems_and_the_latex_lecture(result):
    res, names, snapshot = result
    (avoidable,) = [o for o in res.calendar_overlaps if o.is_inevitable is False]
    by_id = {x.id: x for x in snapshot.lessons}
    kinds = {names[by_id[i].discipline_id]: by_id[i].type for i in avoidable.lesson_ids}
    assert kinds == {TS: "PRACTICE", LX: "LECTURE"}
    assert (avoidable.day, avoidable.overlap_start_time, avoidable.overlap_end_time) == (5, "11:40", "13:00")
    assert avoidable.weeks == list(range(1, 7))


def test_practice_and_financial_mathematics_have_no_conflict_free_group_because_their_only_groups_overlap(result):
    """Єдині групи двох дисциплін перетинаються за будь-якого вибору, тож жодна з них не вільна від накладок
    (П-1: обов'язкові заняття цільової групи не конфліктують з рештою вибору)."""
    res, names, _ = result
    compat = group_compat(res, names)
    assert (compat[f"{PR}#1"], compat[f"{FM}#1"]) == ("NOT_FEASIBLE", "NOT_FEASIBLE")
    categories = {names[d.discipline_id]: d.category for d in res.discipline_analysis}
    assert categories[PR] == categories[FM] == "NO_CONFLICT_FREE_GROUP"


def test_control_theory_group_with_unknown_weeks_is_unchecked(result):
    res, names, _ = result
    compat = group_compat(res, names)
    assert compat[f"{TC}#2"] == "UNCHECKED"
    assert compat[f"{TC}#1"] != "UNCHECKED"


def test_electronics_is_unverified_and_generative_ai_is_not_counted(result):
    res, names, snapshot = result
    qualification = {names[d.discipline_id]: d.qualification for d in res.discipline_analysis}
    assert qualification[EL] == "UNVERIFIED"
    ai = next(d for d in snapshot.disciplines if names[d.id] == AI)
    assert ai.status == "NOT_FOUND_IN_SCHEDULE"
    assert not [x for x in snapshot.lessons if x.discipline_id == ai.id]


# --- Стабільність до порядку UUID ----------------------------------------------------------------------------------


def outcome_of(run: Analysed) -> dict[str, Any]:
    """Усе, що бачить студент, без самих id: категорії, допустимість груп, перетини за назвами дисциплін."""
    res, names, snapshot = run.result, run.names, run.snapshot
    by_id = {x.id: x for x in snapshot.lessons}
    disciplines = [(names[d.discipline_id], d.category, d.qualification) for d in res.discipline_analysis]
    groups = [(names[g.group_id], g.compatibility) for g in res.group_categories]
    overlaps = [
        (
            sorted((names[by_id[i].discipline_id], by_id[i].type) for i in o.lesson_ids),
            o.is_inevitable,
            o.proof_scope,
            (o.day, o.overlap_start_time, o.overlap_end_time),
            list(o.weeks),
        )
        for o in res.calendar_overlaps
    ]
    return {
        "outcome": (res.outcome, res.coverage),
        "disciplines": sorted(disciplines, key=repr),
        "groups": sorted(groups),
        "overlaps": sorted(overlaps, key=repr),
        "guide": len(res.registration_guide),
    }


@pytest.mark.parametrize("seed", range(8))
def test_result_does_not_depend_on_the_order_of_uuids(seed, inp, schedules, result):
    """Для симетричної накладки ядро обирає опорний контекст за мінімальним id (`local.py`), тож демо розкладене
    так, щоб категорії від UUID не залежали. Тест різно впорядковує id й вимагає однакового результату."""
    baseline = outcome_of(Analysed(result[0], result[1], result[2]))
    inp_payload, *schedule_payloads = reseed_ids(seed, inp, *(payload for payload, _ in schedules.values()))
    run = analyse(inp_payload, schedule_payloads)
    assert outcome_of(run) == baseline
