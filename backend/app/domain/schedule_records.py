"""Записи розкладів для ефективного набору (data-model.md §6.3, §8; domain-model.md §3.3–§3.5, §5.1; епік 4 §6.4).

Чиста функція: на вході знімки джерел і підтверджені зіставлення, на виході імпортовані групи, заняття й нерозв'язані
записи зіставлених курсів. Нічого не зберігає й не залежить від DTO.

- Записи курсу входять лише через підтверджений `Mapping`; курси без зіставлення (зокрема поза ІНП) не входять.
- ID імпортованої групи чи заняття — ID запису знімка.
- Розклад іншого семестру не входить; розклад із невідомим семестром входить, але його заняття не розміщуються
  (`PERIOD_UNCONFIRMED`, рішення Т1 від 24.11, епік 4 §14 п. 8).
- Нерозв'язані записи без курсу входять завжди, записи зіставлених курсів — із дисципліною, решта — ні (§14 п. 2).

Модуль не імпортує `domain/effective.py` у виконанні (лише для типів), щоб `effective.py` міг його викликати.
"""

from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from app.domain.schedule_courses import ACTIVE_SCHEDULE_STATUSES
from app.schemas.workspace import DuplicateDecision

if TYPE_CHECKING:
    from app.domain.effective import SourceFile
    from app.schemas.workspace import Mapping as WorkspaceMapping


@dataclass(frozen=True)
class ImportedGroup:
    id: str
    discipline_id: str
    name: str
    file_id: str
    generation: int
    location: str
    # Імена полів, виправлених через `recordEdits` (api.md `manuallyEditedFields`); лише крок 5 ефективного набору.
    edited_fields: tuple[str, ...] = ()
    # Записи, обʼєднані з цим за рішенням `MERGE_SAME` (`duplicate_merge.py`); джерела лишаються простежуваними.
    also_from: tuple["ImportedGroup", ...] = ()


@dataclass(frozen=True)
class ImportedLesson:
    id: str
    discipline_id: str
    type: str | None
    # Групи практичного з запису знімка; групи лекції визначає ефективний набір (усі групи дисципліни).
    group_record_ids: tuple[str, ...]
    day: int | None
    start_time: str | None
    end_time: str | None
    weeks: list[int] | None
    room: str | None
    teacher: str | None
    file_id: str
    generation: int
    location: str
    period_confirmed: bool
    edited_fields: tuple[str, ...] = ()
    # Однакові заняття з інших файлів, зведені з цим після обʼєднання груп (`duplicate_merge.py`).
    also_from: tuple["ImportedLesson", ...] = ()


@dataclass(frozen=True)
class UnresolvedRecord:
    id: str
    file_id: str
    discipline_id: str | None
    group_ids: list[str]
    location: str
    code: str
    message: str


@dataclass
class ScheduleRecords:
    groups: list[ImportedGroup] = field(default_factory=list)
    lessons: list[ImportedLesson] = field(default_factory=list)
    unresolved: list[UnresolvedRecord] = field(default_factory=list)
    # Дисципліни, які мають записи з розкладу з невідомим семестром (issue `PERIOD_UNCONFIRMED`).
    period_unconfirmed_discipline_ids: set[str] = field(default_factory=set)
    # Зіставлені дисципліни, що мають записи в кожному файлі: запис без курсу може належати будь-якій із них.
    discipline_ids_by_file: dict[str, set[str]] = field(default_factory=dict)
    # Обʼєднані групи: id поглиненого запису → id канонічної групи (`duplicate_merge.py`); посилання на нього
    # (ручні заняття) переходять до канонічної.
    group_merges: dict[str, str] = field(default_factory=dict)


def confirmed_mappings(mappings: "Sequence[WorkspaceMapping]") -> dict[str, list[str]]:
    """Підтверджені зіставлення `{disciplineId: [courseRecordId]}` з `WorkspaceChanges.mappings` (data-model.md §7)."""
    return {m.discipline_id: list(m.course_record_ids) for m in mappings}


def semester_schedules(semester: str, files: "Sequence[SourceFile]") -> "list[SourceFile]":
    """Чинні розклади обраного семестру й розклади з невідомим семестром (data-model.md §8 п. 2), у порядку входу."""
    return [
        f
        for f in files
        if f.source_type == "SCHEDULE"
        and f.status in ACTIVE_SCHEDULE_STATUSES
        and f.payload is not None
        and f.payload["periodEvidence"]["semester"] in (semester, None)
    ]


def read_schedule_records(
    semester: str,
    files: "Sequence[SourceFile]",
    mappings: Mapping[str, Sequence[str]],
    discipline_ids: Collection[str],
) -> ScheduleRecords:
    """Записи зіставлених курсів чинних розкладів обраного семестру: файли — в порядку входу, записи — як у знімку."""
    course_discipline = {
        course_id: discipline_id
        for discipline_id, course_ids in mappings.items()
        if discipline_id in discipline_ids
        for course_id in course_ids
    }
    result = ScheduleRecords()
    for file in semester_schedules(semester, files):
        payload = file.payload
        if payload is None:  # semester_schedules їх уже відкинув; перевірка для типів
            continue
        period_confirmed = payload["periodEvidence"]["semester"] == semester
        file_disciplines = result.discipline_ids_by_file.setdefault(file.id, set())

        group_ids: set[str] = set()
        for record in payload["groups"]:
            discipline_id = course_discipline.get(record["courseId"])
            if discipline_id is None:
                continue
            group_ids.add(record["id"])
            file_disciplines.add(discipline_id)
            result.groups.append(
                ImportedGroup(
                    record["id"], discipline_id, record["name"], file.id, file.generation, record["sourceLocation"]
                )
            )
            if not period_confirmed:
                result.period_unconfirmed_discipline_ids.add(discipline_id)

        for record in payload["lessons"]:
            discipline_id = course_discipline.get(record["courseId"])
            if discipline_id is None:
                continue
            file_disciplines.add(discipline_id)
            result.lessons.append(
                ImportedLesson(
                    id=record["id"],
                    discipline_id=discipline_id,
                    type=record["type"],
                    group_record_ids=tuple(g for g in record["groupRecordIds"] if g in group_ids),
                    day=record["day"],
                    start_time=record["startTime"],
                    end_time=record["endTime"],
                    weeks=list(record["weeks"]) if record["weeks"] is not None else None,
                    room=record["room"],
                    teacher=record["teacher"],
                    file_id=file.id,
                    generation=file.generation,
                    location=record["sourceLocation"],
                    period_confirmed=period_confirmed,
                )
            )
            if not period_confirmed:
                result.period_unconfirmed_discipline_ids.add(discipline_id)

        for record in payload["unresolvedRecords"]:
            course_id = record["courseId"]
            discipline_id = course_discipline.get(course_id) if course_id is not None else None
            if course_id is not None and discipline_id is None:
                continue  # курс без підтвердженого зіставлення в аналіз не потрапляє (§14 п. 2)
            result.unresolved.append(
                UnresolvedRecord(
                    id=record["id"],
                    file_id=file.id,
                    discipline_id=discipline_id,
                    group_ids=[g for g in record["groupRecordIds"] if g in group_ids],
                    location=record["sourceLocation"],
                    code=record["code"],
                    message=record["message"],
                )
            )
            if discipline_id is not None and not period_confirmed:
                result.period_unconfirmed_discipline_ids.add(discipline_id)
    return result


def is_duplicate_cluster(members: Sequence[tuple[str, str, str]]) -> bool:
    """Єдине визначення можливого дубля групи (US-09.1; епік 4 §6.4).

    `members` — записи груп як `(discipline_id, name, file_id)`. Це дубль, якщо всі записи мають ту саму дисципліну
    й те саме позначення, а походять щонайменше з двох різних файлів. Виявлення (`duplicate_group_ids`) і перевірка
    рішення (`effective.is_duplicate_candidate_set`) спираються на цю функцію, щоб визначення не розійшлися.
    """
    if len({(discipline_id, name) for discipline_id, name, _ in members}) != 1:
        return False
    return len({file_id for _, _, file_id in members}) > 1


def duplicate_group_ids(groups: Sequence[ImportedGroup], decisions: Sequence[DuplicateDecision] = ()) -> set[str]:
    """Нерозв'язані можливі дублі (US-09.1): та сама дисципліна ІНП і те саме позначення групи з різних файлів.

    Однакова назва групи в різних дисциплінах дублем не є (епік 4 §6.4). Рішення `GROUP`-типу (`MERGE_SAME` чи
    `KEEP_DISTINCT`, data-model.md §8 крок 4) знімають позначку з записів, які воно називає разом із щонайменше одним
    іншим записом того самого дубля. Записи `MERGE_SAME` обʼєднує `duplicate_merge.py` ще до цього виклику (група з
    `also_from` уже вирішена); записи `KEEP_DISTINCT` лишаються окремими.
    """
    members: dict[tuple[str, str], list[ImportedGroup]] = {}
    for g in groups:
        members.setdefault((g.discipline_id, g.name), []).append(g)
    # Група, обʼєднана за `MERGE_SAME` (`duplicate_merge.py`), уже вирішена: її записи не є нерозвʼязаним дублем.
    resolved: set[str] = {g.id for g in groups if g.also_from}
    for decision in decisions:
        if decision.record_type != "GROUP":
            continue
        named = set(decision.record_ids)
        for cluster in members.values():
            covered = {g.id for g in cluster if g.id in named}
            if len(covered) > 1:
                resolved |= covered
    return {
        g.id
        for cluster in members.values()
        if is_duplicate_cluster([(g.discipline_id, g.name, g.file_id) for g in cluster])
        for g in cluster
        if g.id not in resolved
    }


_TIME_FORMAT_LENGTH = 5


def _valid_time(value: str) -> bool:
    if (
        len(value) != _TIME_FORMAT_LENGTH
        or value[2] != ":"
        or not (value[:2] + value[3:]).isascii()
        or not (value[:2] + value[3:]).isdigit()
    ):
        return False
    return int(value[:2]) <= 23 and int(value[3:]) <= 59


def placement_reasons(
    *,
    period_confirmed: bool,
    membership_known: bool,
    duplicate: bool,
    day: int | None,
    start_time: str | None,
    end_time: str | None,
    weeks: Sequence[int] | None,
) -> list[str]:
    """Причини `UNPLACED` у порядку `api.md` §3 `CalendarPlacementDTO`; порожній перелік означає `PLACEABLE`.

    Невідомі значення не заповнюються припущеннями (НП-8): невідомі тижні не означають «щотижня».
    """
    reasons: list[str] = []
    if not period_confirmed:
        reasons.append("PERIOD_UNCONFIRMED")
    if not membership_known:
        reasons.append("UNRESOLVED_MEMBERSHIP")
    if duplicate:
        reasons.append("UNRESOLVED_DUPLICATE")
    if day is None:
        reasons.append("MISSING_DAY")
    if start_time is None or end_time is None:
        reasons.append("MISSING_TIME")
    elif not (_valid_time(start_time) and _valid_time(end_time)) or start_time >= end_time:
        reasons.append("INVALID_TIME")
    if not weeks:
        reasons.append("MISSING_WEEKS")
    return reasons
