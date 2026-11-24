"""Ефективний набір обраного семестру (data-model.md §8; domain-model.md §3.3–§3.5; епік §5.3).

Чиста функція: на вході знімки джерел і WorkspaceChanges, на виході дисципліни, групи, заняття,
issues і готовність. Нічого не зберігає; ефективний вхід не матеріалізується (data-model.md §8).
У першому епіку джерелом є лише ІНП, тому зіставлень і розкладів немає.
"""

from dataclasses import dataclass, field
from typing import Any

from app.domain.period import effective_week_count
from app.schemas.workspace import WorkspaceChanges

ACTIVE_FILE_STATUSES = ("PROCESSED", "PROCESSED_WITH_WARNINGS")


@dataclass(frozen=True)
class SourceFile:
    id: str
    generation: int
    source_type: str
    status: str
    payload: dict[str, Any] | None


@dataclass(frozen=True)
class SourceRef:
    file_id: str
    generation: int
    record_id: str
    location: str


@dataclass
class Discipline:
    id: str
    name: str
    type: str | None
    semester: str | None
    sources: list[SourceRef]
    added_manually: bool
    edited_fields: list[str]
    status: str = "NOT_FOUND_IN_SCHEDULE"
    data_complete: bool = False


@dataclass
class Group:
    id: str
    discipline_id: str
    name: str
    added_manually: bool
    lesson_ids: list[str] = field(default_factory=list)
    status: str = "UNCHECKED_MISSING_DATA"


@dataclass
class Lesson:
    id: str
    discipline_id: str
    type: str
    group_ids: list[str]
    day: int
    start_time: str
    end_time: str
    weeks: list[int]
    room: str | None
    teacher: str | None
    added_manually: bool


@dataclass(frozen=True)
class Issue:
    code: str
    discipline_id: str | None
    group_id: str | None
    record_id: str | None
    message: str


@dataclass
class EffectiveInput:
    disciplines: list[Discipline]
    groups: list[Group]
    lessons: list[Lesson]
    issues: list[Issue]
    readiness: str
    effective_week_count: int

    def discipline(self, discipline_id: str) -> Discipline | None:
        return next((d for d in self.disciplines if d.id == discipline_id), None)

    def group(self, group_id: str) -> Group | None:
        return next((g for g in self.groups if g.id == group_id), None)

    def groups_of(self, discipline_id: str) -> list[Group]:
        return [g for g in self.groups if g.discipline_id == discipline_id]


def _inp_disciplines(semester: str, files: list[SourceFile], changes: WorkspaceChanges) -> list[Discipline]:
    type_edits = {e.discipline_id: e.type for e in changes.discipline_type_edits}
    semester_edits = {e.discipline_id: e.semester for e in changes.discipline_semester_edits}
    result = []
    for file in files:
        if file.source_type != "INP" or file.status not in ACTIVE_FILE_STATUSES or file.payload is None:
            continue
        for record in file.payload["disciplines"]:
            record_id = record["id"]
            effective_semester = semester_edits.get(record_id, record["semester"])
            # Запис із нерозпізнаним семестром залишається видимим для уточнення (епік §5.3).
            if effective_semester not in (semester, None):
                continue
            edited = [
                name for name, edits in (("type", type_edits), ("semester", semester_edits)) if record_id in edits
            ]
            result.append(
                Discipline(
                    id=record_id,
                    name=record["name"],
                    type=type_edits.get(record_id, record["type"]),
                    semester=effective_semester,
                    sources=[SourceRef(file.id, file.generation, record_id, record["sourceLocation"])],
                    added_manually=False,
                    edited_fields=edited,
                )
            )
    return result


def build_effective_input(
    semester: str, week_count: int, files: list[SourceFile], changes: WorkspaceChanges
) -> EffectiveInput:
    disciplines = _inp_disciplines(semester, files, changes)
    disciplines += [
        Discipline(
            id=m.id, name=m.name, type=m.type, semester=m.semester, sources=[], added_manually=True, edited_fields=[]
        )
        for m in changes.manual_disciplines
        if m.semester == semester
    ]
    discipline_ids = {d.id for d in disciplines}

    groups = [
        Group(id=g.id, discipline_id=g.discipline_id, name=g.name, added_manually=True)
        for g in changes.manual_groups
        if g.discipline_id in discipline_ids
    ]
    group_ids_by_discipline: dict[str, list[str]] = {}
    for g in groups:
        group_ids_by_discipline.setdefault(g.discipline_id, []).append(g.id)

    lessons = []
    for m in changes.manual_lessons:
        if m.discipline_id not in discipline_ids:
            continue
        discipline_groups = group_ids_by_discipline.get(m.discipline_id, [])
        # Спільна лекція — один запис, обов'язковий для всіх груп дисципліни (НП-2).
        group_ids = (
            list(discipline_groups) if m.type == "LECTURE" else [g for g in m.group_ids if g in discipline_groups]
        )
        lessons.append(
            Lesson(
                id=m.id,
                discipline_id=m.discipline_id,
                type=m.type,
                group_ids=group_ids,
                day=m.day,
                start_time=m.start_time,
                end_time=m.end_time,
                weeks=list(m.weeks),
                room=m.room,
                teacher=m.teacher,
                added_manually=True,
            )
        )

    groups_by_id = {g.id: g for g in groups}
    for lesson in lessons:
        for group_id in lesson.group_ids:
            groups_by_id[group_id].lesson_ids.append(lesson.id)

    confirmed = set(changes.confirmed_group_ids)
    for g in groups:
        g.status = "COMPLETE" if g.id in confirmed and g.lesson_ids else "UNCHECKED_MISSING_DATA"

    no_classes = set(changes.no_scheduled_classes_discipline_ids)
    for d in disciplines:
        own_groups = [g for g in groups if g.discipline_id == d.id]
        if d.id in no_classes:
            d.status = "NO_SCHEDULED_CLASSES"
        elif any(g.lesson_ids for g in own_groups):
            d.status = "CONFIRMED"
        else:
            d.status = "NOT_FOUND_IN_SCHEDULE"
        d.data_complete = d.status == "NO_SCHEDULED_CLASSES" or (
            d.status == "CONFIRMED" and bool(own_groups) and all(g.status == "COMPLETE" for g in own_groups)
        )

    issues = []
    for d in disciplines:
        if d.semester is None:
            record_id = d.sources[0].record_id if d.sources else None
            issues.append(
                Issue(
                    "DISCIPLINE_PERIOD_UNCONFIRMED",
                    d.id,
                    None,
                    record_id,
                    "Не визначено семестр дисципліни. Вкажіть його.",
                )
            )
        if d.status == "NOT_FOUND_IN_SCHEDULE":
            issues.append(
                Issue(
                    "MISSING_SCHEDULE",
                    d.id,
                    None,
                    None,
                    "Занять дисципліни не знайдено. Додайте групи й заняття вручну.",
                )
            )
        # Дисципліна без планових занять повна й не потребує вибору групи: її групи видимі, але не є прогалиною
        # (domain-model.md §3.5; рішення Т1, 22.11, епік 2 §14.4).
        if d.status == "NO_SCHEDULED_CLASSES":
            continue
        for g in groups:
            if g.discipline_id == d.id and g.status == "UNCHECKED_MISSING_DATA":
                issues.append(Issue("INCOMPLETE_GROUP", d.id, g.id, None, "Склад занять групи не підтверджено."))

    if not disciplines:
        readiness = "EMPTY"
    elif changes.plan_list_confirmed and not issues and all(d.data_complete for d in disciplines):
        readiness = "FULL"
    else:
        readiness = "PARTIAL"

    return EffectiveInput(
        disciplines=disciplines,
        groups=groups,
        lessons=lessons,
        issues=issues,
        readiness=readiness,
        effective_week_count=effective_week_count(week_count, (lesson.weeks for lesson in lessons)),
    )


@dataclass
class PlanListSummary:
    """Переліки відповіді `POST /input/confirm` (api.md §6; domain-model.md §3.5, §4)."""

    included_discipline_ids: list[str]
    unaccounted_discipline_ids: list[str]
    unchecked_group_ids: list[str]


def plan_list_summary(effective: EffectiveInput) -> PlanListSummary:
    """Що буде враховано в аналізі, а що ні. Чиста функція над `EffectiveInput`: вхід не змінюється.

    Враховані: дисципліна `NO_SCHEDULED_CLASSES` або з хоча б однією групою `COMPLETE`; решта дисциплін неврахована.
    Неперевірені групи: `UNCHECKED_MISSING_DATA`, крім груп дисципліни `NO_SCHEDULED_CLASSES`. Порядок — як у вході.
    """
    no_classes = {d.id for d in effective.disciplines if d.status == "NO_SCHEDULED_CLASSES"}
    with_complete_group = {g.discipline_id for g in effective.groups if g.status == "COMPLETE"}
    included = [d.id for d in effective.disciplines if d.id in no_classes or d.id in with_complete_group]
    included_set = set(included)
    return PlanListSummary(
        included_discipline_ids=included,
        unaccounted_discipline_ids=[d.id for d in effective.disciplines if d.id not in included_set],
        unchecked_group_ids=[
            g.id for g in effective.groups if g.status == "UNCHECKED_MISSING_DATA" and g.discipline_id not in no_classes
        ],
    )
