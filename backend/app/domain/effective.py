"""Ефективний набір обраного семестру (data-model.md §8; domain-model.md §3.3–§3.5; епік §5.3).

Чиста функція: на вході знімки джерел і WorkspaceChanges, на виході дисципліни, групи, заняття,
issues і готовність. Нічого не зберігає; ефективний вхід не матеріалізується (data-model.md §8).
Записи розкладів входять лише через підтверджені зіставлення (епік 4 §6.4, `domain/schedule_records.py`).
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from app.domain.duplicate_merge import apply_duplicate_merges, collapse_identical_lectures
from app.domain.matching import MappingCandidate, mapping_candidates
from app.domain.period import effective_week_count
from app.domain.record_corrections import apply_record_corrections
from app.domain.schedule_courses import ScheduleCourse, read_schedule_courses
from app.domain.schedule_records import (
    ImportedLesson,
    ScheduleRecords,
    UnresolvedRecord,
    confirmed_mappings,
    duplicate_group_ids,
    is_duplicate_cluster,
    placement_reasons,
    read_schedule_records,
    semester_schedules,
)
from app.schemas.workspace import WorkspaceChanges

ACTIVE_FILE_STATUSES = ("PROCESSED", "PROCESSED_WITH_WARNINGS")


@dataclass(frozen=True)
class SourceFile:
    id: str
    generation: int
    source_type: str
    status: str
    payload: dict[str, Any] | None
    # Номер розкладу в сесії («Розклад N»); лише для підписів груп з однаковою назвою.
    slot_number: int | None = None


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
    # Походження імпортованої групи; у ручної групи джерел немає.
    sources: list[SourceRef] = field(default_factory=list)
    edited_fields: list[str] = field(default_factory=list)
    # Назва для показу: збігається з `name`, а для груп з однаковою назвою в дисципліні додає джерело (див. нижче).
    display_name: str = ""


def group_display_names(groups: Sequence[Group], file_slots: Mapping[str, int | None]) -> dict[str, str]:
    """Назви груп для показу: групи тієї самої дисципліни з однаковою назвою (без урахування регістру) отримують
    джерело, щоб їх можна було відрізнити в календарі, перетинах і звіті: `1 (Розклад 2)`; обʼєднана з кількох
    файлів — `1 (Розклад 1, 2)`; ручна — `1 (додано вручну)`. Решта груп лишається з власною назвою.

    Назва групи (`Group.name`) не змінюється: за нею працюють виявлення дубля, рішення й перевірка унікальності."""
    shared: dict[tuple[str, str], int] = {}
    for g in groups:
        key = (g.discipline_id, g.name.casefold())
        shared[key] = shared.get(key, 0) + 1
    return {
        g.id: f"{g.name} ({_source_label(g, file_slots)})"
        if shared[(g.discipline_id, g.name.casefold())] > 1
        else g.name
        for g in groups
    }


def _source_label(group: Group, file_slots: Mapping[str, int | None]) -> str:
    if not group.sources:
        return "додано вручну"
    slots = sorted({slot for s in group.sources if (slot := file_slots.get(s.file_id)) is not None})
    return f"Розклад {', '.join(str(n) for n in slots)}" if slots else "імпортована"


def groups_with_changed_composition(before: "EffectiveInput", after: "EffectiveInput") -> set[str]:
    """Групи, що є в обох входах і мають інший склад (domain-model.md §3.4): інші записи-джерела групи, інші заняття
    чи інші записи-джерела заняття. Нові, зниклі й незмінені групи не рахуються. Використовується, щоб скасувати
    підтвердження груп, склад яких змінила зміна зіставлення (додано чи прибрано файл, зокрема обʼєднаної групи)."""

    def signature(effective: "EffectiveInput") -> dict[str, tuple[object, ...]]:
        lessons = {x.id: x for x in effective.lessons}
        return {
            g.id: (
                tuple(sorted(s.record_id for s in g.sources)),
                tuple(
                    sorted(
                        (lesson_id, tuple(sorted(s.record_id for s in lessons[lesson_id].sources)))
                        for lesson_id in g.lesson_ids
                        if lesson_id in lessons
                    )
                ),
            )
            for g in effective.groups
        }

    old, new = signature(before), signature(after)
    return {group_id for group_id, value in old.items() if group_id in new and new[group_id] != value}


def is_duplicate_candidate_set(records: Sequence[tuple[Group, SourceRef | None]]) -> bool:
    """Чи можуть записи груп бути записами одного дубля (US-09.1) для рішення `duplicate-resolution`.

    Запис — це група й те джерело, що відповідає id запису (`EffectiveInput.group_record`): обʼєднана група має
    кілька записів-джерел. Визначення дубля — `is_duplicate_cluster` (`schedule_records.py`), те саме, що й у
    `duplicate_group_ids`. Додатково для рішення: усі записи імпортовані й кожен походить з окремого файлу."""
    members: list[tuple[str, str, str]] = []
    for group, source in records:
        if source is None:
            return False
        members.append((group.discipline_id, group.name, source.file_id))
    if len({file_id for _, _, file_id in members}) < len(members):
        return False
    return is_duplicate_cluster(members)


@dataclass
class Lesson:
    id: str
    discipline_id: str
    type: str | None
    group_ids: list[str]
    day: int | None
    start_time: str | None
    end_time: str | None
    weeks: list[int] | None
    room: str | None
    teacher: str | None
    added_manually: bool
    sources: list[SourceRef] = field(default_factory=list)
    edited_fields: list[str] = field(default_factory=list)
    # calendarPlacement (api.md §3): PLACEABLE лише за порожнього переліку причин.
    placement_status: str = "PLACEABLE"
    placement_reasons: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class Issue:
    code: str
    discipline_id: str | None
    group_id: str | None
    record_id: str | None
    message: str


@dataclass(frozen=True)
class ActiveMapping:
    """Чинне зіставлення дисципліни ефективного набору: лише курси чинних розкладів (data-model.md §7, §8).

    Порядок — порядок збереження в `WorkspaceChanges.mappings`, для дисципліни береться останнє значення
    (`confirmed_mappings`: одна дисципліна — один запис). Контракт порядок не гарантує."""

    discipline_id: str
    course_record_ids: tuple[str, ...]


@dataclass
class EffectiveInput:
    disciplines: list[Discipline]
    groups: list[Group]
    lessons: list[Lesson]
    issues: list[Issue]
    readiness: str
    effective_week_count: int
    unresolved_records: list[UnresolvedRecord] = field(default_factory=list)
    # Курси чинних розкладів і кандидати зіставлення: одне джерело і для статусу дисципліни, і для InputDTO.
    schedule_courses: list[ScheduleCourse] = field(default_factory=list)
    mapping_candidates: list[MappingCandidate] = field(default_factory=list)
    mappings: list[ActiveMapping] = field(default_factory=list)
    # Причини, через які групу не можна підтвердити: одне джерело для статусу групи і `PUT /groups/{id}/confirmation`.
    group_gaps: dict[str, list[str]] = field(default_factory=dict)

    def discipline(self, discipline_id: str) -> Discipline | None:
        return next((d for d in self.disciplines if d.id == discipline_id), None)

    def group(self, group_id: str) -> Group | None:
        return next((g for g in self.groups if g.id == group_id), None)

    def group_record(self, record_id: str) -> tuple[Group, SourceRef | None] | None:
        """Група за id запису розкладу: id групи чи id запису, обʼєднаного в неї рішенням `MERGE_SAME`.

        Другий елемент — джерело цього запису (`None` — ручна група, у неї записів немає)."""
        for group in self.groups:
            if group.id == record_id:
                return group, group.sources[0] if group.sources else None
            source = next((s for s in group.sources if s.record_id == record_id), None)
            if source is not None:
                return group, source
        return None

    def lesson(self, lesson_id: str) -> Lesson | None:
        return next((x for x in self.lessons if x.id == lesson_id), None)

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
    mappings = confirmed_mappings(changes.mappings)
    records = read_schedule_records(semester, files, mappings, discipline_ids)
    # Крок 5: правки й видалення помилкових записів — після зіставлення, до ручних сутностей і пошуку дублів.
    records = apply_record_corrections(records, changes.record_edits, changes.suppressed_records, discipline_ids)
    # Крок 4: однакові спільні лекції з різних файлів зводяться в одну (§14 п. 24); рішення `MERGE_SAME`
    # обʼєднують групи-дублі, решта рішень лише знімає позначку дубля.
    records = collapse_identical_lectures(records)
    records = apply_duplicate_merges(records, changes.duplicate_decisions)
    duplicates = duplicate_group_ids(records.groups, changes.duplicate_decisions)

    groups = [
        Group(
            id=g.id,
            discipline_id=g.discipline_id,
            name=g.name,
            added_manually=True,
            edited_fields=list(g.edited_fields),
        )
        for g in changes.manual_groups
        if g.discipline_id in discipline_ids
    ]
    groups += [
        Group(
            id=g.id,
            discipline_id=g.discipline_id,
            name=g.name,
            added_manually=False,
            sources=[SourceRef(m.file_id, m.generation, m.id, m.location) for m in (g, *g.also_from)],
            edited_fields=list(g.edited_fields),
        )
        for g in records.groups
    ]
    group_ids_by_discipline: dict[str, list[str]] = {}
    for g in groups:
        group_ids_by_discipline.setdefault(g.discipline_id, []).append(g.id)

    lessons = _manual_lessons(changes, discipline_ids, group_ids_by_discipline, records.group_merges)
    lessons += _imported_lessons(records, group_ids_by_discipline, duplicates)

    groups_by_id = {g.id: g for g in groups}
    for lesson in lessons:
        for group_id in lesson.group_ids:
            groups_by_id[group_id].lesson_ids.append(lesson.id)

    file_slots = {f.id: f.slot_number for f in files}
    for group_id, label in group_display_names(groups, file_slots).items():
        groups_by_id[group_id].display_name = label

    group_gaps = _group_gaps(groups, lessons, records, duplicates)
    _set_group_statuses(groups, group_gaps, set(changes.confirmed_group_ids))

    # Курси лише чинних розкладів обраного семестру; зіставлення з курсом поза ними нічого не підтверджує
    # й не ховає кандидатів (domain-model.md §3.3).
    courses = read_schedule_courses(semester_schedules(semester, files))
    present = {c.id for c in courses}
    active_mappings = {d: [c for c in ids if c in present] for d, ids in mappings.items()}
    candidate_list = mapping_candidates(disciplines, courses, active_mappings)
    candidates = {c.discipline_id for c in candidate_list}
    # Може містити дисципліни поза ефективним набором: нижче використовується лише в циклі по `disciplines`.
    mapped = {discipline_id for discipline_id, course_ids in active_mappings.items() if course_ids}
    # Для DTO: лише дисципліни ефективного набору й лише чинні курси, у порядку збереження.
    visible_mappings = [
        ActiveMapping(d, tuple(ids)) for d, ids in active_mappings.items() if ids and d in discipline_ids
    ]
    no_classes = set(changes.no_scheduled_classes_discipline_ids)
    for d in disciplines:
        own_groups = [g for g in groups if g.discipline_id == d.id]
        if d.id in no_classes:
            d.status = "NO_SCHEDULED_CLASSES"
        elif d.id in mapped or any(g.lesson_ids for g in own_groups):
            d.status = "CONFIRMED"
        elif d.id in candidates:
            # Кандидат лише пропонує відповідник: issue MAPPING_UNCONFIRMED не створюється (рішення Т2 за 14.1).
            d.status = "NEEDS_MATCHING_CONFIRMATION"
        else:
            d.status = "NOT_FOUND_IN_SCHEDULE"
        d.data_complete = d.status == "NO_SCHEDULED_CLASSES" or (
            d.status == "CONFIRMED" and bool(own_groups) and all(g.status == "COMPLETE" for g in own_groups)
        )

    issues = _issues(disciplines, groups, records, duplicates)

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
        unresolved_records=records.unresolved,
        schedule_courses=courses,
        mapping_candidates=candidate_list,
        mappings=visible_mappings,
        group_gaps=group_gaps,
    )


def _manual_lessons(
    changes: WorkspaceChanges,
    discipline_ids: set[str],
    group_ids_by_discipline: dict[str, list[str]],
    group_merges: dict[str, str],
) -> list[Lesson]:
    lessons = []
    for m in changes.manual_lessons:
        if m.discipline_id not in discipline_ids:
            continue
        discipline_groups = group_ids_by_discipline.get(m.discipline_id, [])
        # Спільна лекція — один запис, обов'язковий для всіх груп дисципліни, зокрема імпортованих (НП-2).
        # Посилання на обʼєднану (поглинену) групу веде до канонічної групи.
        group_ids = (
            list(discipline_groups)
            if m.type == "LECTURE"
            else [g for g in dict.fromkeys(group_merges.get(g, g) for g in m.group_ids) if g in discipline_groups]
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
                edited_fields=list(m.edited_fields),
            )
        )
    return lessons


def _imported_lessons(
    records: ScheduleRecords, group_ids_by_discipline: dict[str, list[str]], duplicates: set[str]
) -> list[Lesson]:
    lessons = []
    for x in records.lessons:
        is_lecture = x.type == "LECTURE"
        # Лекція розкладу — для всіх груп зіставленої дисципліни, зокрема ручних (data-model.md §6.3).
        discipline_groups = group_ids_by_discipline.get(x.discipline_id, [])
        # Групи практичного — з запису знімка або з правки; лише наявні групи його дисципліни (зокрема ручні).
        group_ids = list(discipline_groups) if is_lecture else [g for g in x.group_record_ids if g in discipline_groups]
        reasons = placement_reasons(
            period_confirmed=x.period_confirmed,
            membership_known=_membership_known(x),
            duplicate=any(g in duplicates for g in x.group_record_ids),
            day=x.day,
            start_time=x.start_time,
            end_time=x.end_time,
            weeks=x.weeks,
        )
        lessons.append(
            Lesson(
                id=x.id,
                discipline_id=x.discipline_id,
                type=x.type,
                group_ids=group_ids,
                day=x.day,
                start_time=x.start_time,
                end_time=x.end_time,
                weeks=x.weeks,
                room=x.room,
                teacher=x.teacher,
                added_manually=False,
                sources=[SourceRef(m.file_id, m.generation, m.id, m.location) for m in (x, *x.also_from)],
                edited_fields=list(x.edited_fields),
                placement_status="UNPLACED" if reasons else "PLACEABLE",
                placement_reasons=reasons,
            )
        )
    return lessons


def _membership_known(x: ImportedLesson) -> bool:
    """Лекція — для всіх груп дисципліни; практичне — для груп запису; тип `null` означає невідому належність."""
    return x.type == "LECTURE" or (x.type == "PRACTICE" and bool(x.group_record_ids))


def _group_gaps(
    groups: list[Group], lessons: list[Lesson], records: ScheduleRecords, duplicates: set[str]
) -> dict[str, list[str]]:
    """Причини, через які групу не можна підтвердити (api.md §6; domain-model.md §3.4).

    Порядок: немає занять, UNPLACED-заняття, дубль, нерозв'язаний запис.

    Не залежить від того, чи групу вже підтверджено. Накладка всередині групи прогалиною не є.
    """
    lessons_by_id = {lesson.id: lesson for lesson in lessons}
    # Нерозв'язаний запис із невідомою належністю може бути обов'язковим для будь-якої групи дисципліни,
    # тож повноту її груп підтвердити не можна (НП-2, domain-model.md §5.1).
    blocked_disciplines = {r.discipline_id for r in records.unresolved if r.discipline_id is not None}
    # Запис без курсу може належати будь-якій зіставленій дисципліні свого файлу (AGENTS.md §6).
    for r in records.unresolved:
        if r.discipline_id is None:
            blocked_disciplines |= records.discipline_ids_by_file.get(r.file_id, set())
    blocked_disciplines |= {x.discipline_id for x in records.lessons if not _membership_known(x)}
    blocked_groups = {g for r in records.unresolved for g in r.group_ids}
    result: dict[str, list[str]] = {}
    for g in groups:
        reasons = []
        if not g.lesson_ids:
            reasons.append("NO_LESSONS")
        if any(lessons_by_id[i].placement_status != "PLACEABLE" for i in g.lesson_ids):
            reasons.append("UNPLACED_LESSON")
        if g.id in duplicates:
            reasons.append("UNRESOLVED_DUPLICATE")
        if g.id in blocked_groups or g.discipline_id in blocked_disciplines:
            reasons.append("UNRESOLVED_RECORD")
        result[g.id] = reasons
    return result


def _set_group_statuses(groups: list[Group], gaps: dict[str, list[str]], confirmed: set[str]) -> None:
    """COMPLETE — лише підтверджена група без прогалин (domain-model.md §3.4)."""
    for g in groups:
        g.status = "COMPLETE" if g.id in confirmed and not gaps[g.id] else "UNCHECKED_MISSING_DATA"


def _issues(
    disciplines: list[Discipline], groups: list[Group], records: ScheduleRecords, duplicates: set[str]
) -> list[Issue]:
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
        if d.id in records.period_unconfirmed_discipline_ids:
            # Одне issue на дисципліну з записами розкладу невідомого семестру (рішення Т1, епік 4 §14 п. 8).
            issues.append(
                Issue(
                    "PERIOD_UNCONFIRMED",
                    d.id,
                    None,
                    None,
                    "Семестр розкладу із заняттями дисципліни не визначено: ці заняття не розміщуються в календарі.",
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
        for g in groups:
            if g.discipline_id != d.id:
                continue
            if g.id in duplicates:
                issues.append(
                    Issue(
                        "UNRESOLVED_DUPLICATE",
                        d.id,
                        g.id,
                        g.id,
                        "Група з такою самою назвою є в іншому файлі розкладу: можливий дубль, записи не об'єднано.",
                    )
                )
            # Дисципліна без планових занять повна й вибору групи не потребує (api.md §3, domain-model.md §3.5).
            if g.status == "UNCHECKED_MISSING_DATA" and d.status != "NO_SCHEDULED_CLASSES":
                issues.append(Issue("INCOMPLETE_GROUP", d.id, g.id, None, "Склад занять групи не підтверджено."))
        issues += [Issue(r.code, d.id, None, r.id, r.message) for r in records.unresolved if r.discipline_id == d.id]
    # Записи без курсу не належать жодній дисципліні, але не пропускаються мовчки (AGENTS.md §6).
    issues += [Issue(r.code, None, None, r.id, r.message) for r in records.unresolved if r.discipline_id is None]
    return issues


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
