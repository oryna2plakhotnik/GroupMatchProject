"""Спільні перевірки парсерів розкладів XLSX і DOCX (Епік 4, частина 4.0; `data-model.md` §6.3.1).

Інтерфейс, який фіксують тести (за патерном `parsers/inp.py`):
    parse_schedule_xlsx(content: bytes) -> tuple[SchedulePayload, list[Warning]]
    parse_schedule_docx(content: bytes) -> tuple[SchedulePayload, list[Warning]]
    ScheduleParseError(code, reason=None) — `code` із `api.md` §11 (FILE_PARSE_FAILED, UNSUPPORTED_FILE_FORMAT,
    IMPORT_LIMIT_EXCEEDED).
Попередження повертаються разом із payload, бо `SchedulePayload` їх не містить (вони зберігаються в `files.warnings`).
`FILE_PERIOD_MISMATCH` парсер не визначає: це робить сервіс (`04-schedules-mapping.md` §6.3).
"""
import json
import re
import uuid
from collections import Counter
from typing import Any

from conftest import FIXTURES

EXPECTED = json.loads((FIXTURES / "schedule_sample.expected.json").read_text(encoding="utf-8"))

XLSX_LOCATION_RE = re.compile(r"^Аркуш \d+, рядок \d+$")
DOCX_LOCATION_RE = re.compile(r"^Таблиця \d+, рядок \d+$")


def lesson_tuples(payload: dict[str, Any]) -> Counter:
    """Заняття у вигляді кортежів (посилання на курс і групи замінено їхніми назвами), без `id` і `sourceLocation`."""
    courses = {c["id"]: c["name"] for c in payload["courses"]}
    groups = {g["id"]: g["name"] for g in payload["groups"]}
    result: Counter = Counter()
    for lesson in payload["lessons"]:
        result[
            (
                courses[lesson["courseId"]],
                lesson["type"],
                tuple(sorted(groups[g] for g in lesson["groupRecordIds"])),
                lesson["day"],
                lesson["startTime"],
                lesson["endTime"],
                tuple(lesson["weeks"]) if lesson["weeks"] is not None else None,
                lesson["room"],
                lesson["teacher"],
            )
        ] += 1
    return result


def expected_lesson_tuples() -> Counter:
    return Counter(
        (
            le["course"],
            le["type"],
            tuple(sorted(le["groups"])),
            le["day"],
            le["startTime"],
            le["endTime"],
            tuple(le["weeks"]) if le["weeks"] is not None else None,
            le["room"],
            le["teacher"],
        )
        for le in EXPECTED["lessons"]
    )


def all_ids(payload: dict[str, Any]) -> list[str]:
    return [
        item["id"]
        for key in ("courses", "groups", "lessons", "unresolvedRecords")
        for item in payload[key]
    ]


def assert_payload_shape(payload: dict[str, Any], location_re: re.Pattern[str]) -> None:
    """Структура `SchedulePayload` (`data-model.md` §6.3): ключі, UUID v4, унікальність, посилання, `sourceLocation`."""
    assert payload["schemaVersion"] == 1
    assert set(payload) == {"schemaVersion", "periodEvidence", "courses", "groups", "lessons", "unresolvedRecords"}
    assert set(payload["periodEvidence"]) == {"academicYearStart", "semester"}
    ids = all_ids(payload)
    assert len(set(ids)) == len(ids), "UUID знімка мають бути унікальні"
    for value in ids:
        assert uuid.UUID(value).version == 4
    course_ids = {c["id"] for c in payload["courses"]}
    group_ids = {g["id"] for g in payload["groups"]}
    for course in payload["courses"]:
        assert set(course) == {"id", "name", "sourceLocation"}
    for group in payload["groups"]:
        assert set(group) == {"id", "courseId", "name", "sourceLocation"}
        assert group["courseId"] in course_ids
    for lesson in payload["lessons"]:
        assert set(lesson) == {
            "id", "courseId", "type", "groupRecordIds", "day", "startTime", "endTime",
            "weeks", "room", "teacher", "sourceLocation",
        }
        assert lesson["courseId"] in course_ids
        assert len(set(lesson["groupRecordIds"])) == len(lesson["groupRecordIds"])
        assert set(lesson["groupRecordIds"]) <= group_ids
        if lesson["type"] == "LECTURE":
            assert lesson["groupRecordIds"] == []
        if lesson["type"] == "PRACTICE":
            assert lesson["groupRecordIds"]
    for record in payload["unresolvedRecords"]:
        assert set(record) == {"id", "courseId", "groupRecordIds", "code", "sourceLocation", "message"}
        assert record["code"] in {"UNSUPPORTED_LESSON_MODEL", "UNRESOLVED_MEMBERSHIP"}
    locations = [
        item["sourceLocation"]
        for key in ("courses", "groups", "lessons", "unresolvedRecords")
        for item in payload[key]
    ]
    for location in locations:
        assert location_re.match(location), location


def assert_matches_expected(payload: dict[str, Any], warnings: list[dict[str, Any]]) -> None:
    """Збіг із `schedule_sample.expected.json` без урахування порядку та `id`."""
    assert payload["periodEvidence"] == EXPECTED["periodEvidence"]
    assert Counter(c["name"] for c in payload["courses"]) == Counter(EXPECTED["courses"])
    courses = {c["id"]: c["name"] for c in payload["courses"]}
    actual_groups = Counter((courses[g["courseId"]], g["name"]) for g in payload["groups"])
    assert actual_groups == Counter((g["course"], g["name"]) for g in EXPECTED["groups"])
    assert lesson_tuples(payload) == expected_lesson_tuples()
    assert payload["unresolvedRecords"] == EXPECTED["unresolvedRecords"] == []
    assert warnings == []
    counts = EXPECTED["counts"]
    assert (len(payload["courses"]), len(payload["groups"]), len(payload["lessons"])) == (
        counts["courses"],
        counts["groups"],
        counts["lessons"],
    )
