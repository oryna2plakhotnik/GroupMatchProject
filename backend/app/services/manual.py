"""Ручне додавання груп і занять (US-09.2; api.md §6; епік §5.4).

Ручні сутності зберігаються у WorkspaceChanges. Валідація — тут, а не у frontend чи БД.
"""

import uuid

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.schemas.common import Meta, MutationDTO
from app.schemas.confirmation import DisciplinePatchIn
from app.schemas.errors import ErrorDetail
from app.schemas.manual import (
    DisciplineCreatedDTO,
    DisciplineCreateIn,
    GroupCreatedDTO,
    GroupCreateIn,
    LessonCreatedDTO,
    LessonCreateIn,
)
from app.schemas.workspace import (
    DisciplineSemesterEdit,
    DisciplineTypeEdit,
    ManualDiscipline,
    ManualGroup,
    ManualLesson,
)
from app.services.access import Mutation, run_mutation
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import LoadedInput, load_input, save_changes
from app.services.mutations import discipline_or_404, mutation_dto

MAX_GROUP_NAME = 100
MAX_DISCIPLINE_NAME = 200


def normalize_group_name(name: str) -> str:
    return " ".join(name.split())


def validated_group_name(
    loaded: LoadedInput, discipline_id: str, raw_name: str, exclude_group_id: str | None = None
) -> str:
    """Нормалізована назва групи або 422/409; `exclude_group_id` — група, яку перейменовують (api.md §6)."""
    name = normalize_group_name(raw_name)
    if not name:
        raise validation_failed([detail("/name", "REQUIRED", "Вкажіть назву групи.")])
    if len(name) > MAX_GROUP_NAME:
        raise validation_failed([detail("/name", "OUT_OF_RANGE", "Назва групи — до 100 символів.")])
    key = name.casefold()
    if any(g.name.casefold() == key and g.id != exclude_group_id for g in loaded.effective.groups_of(discipline_id)):
        raise ApiError(409, "GROUP_NAME_CONFLICT", "Група з такою назвою вже є в дисципліні.")
    return name


def validated_discipline_name(loaded: LoadedInput, raw_name: str) -> str:
    """Нормалізована назва дисципліни або 422 (api.md §6 POST /disciplines; рішення Т1 від 22.11)."""
    name = normalize_group_name(raw_name)
    if not name:
        raise validation_failed([detail("/name", "REQUIRED", "Вкажіть назву дисципліни.")])
    if len(name) > MAX_DISCIPLINE_NAME:
        raise validation_failed([detail("/name", "OUT_OF_RANGE", "Назва дисципліни — до 200 символів.")])
    key = name.casefold()
    # Дубль шукається лише в ефективному наборі обраного семестру (відомий наслідок MVP, api.md §6).
    if any(d.name.casefold() == key for d in loaded.effective.disciplines):
        raise validation_failed([detail("/name", "INCONSISTENT_VALUE", "Дисципліна з такою назвою вже є в переліку.")])
    return name


def add_discipline(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, body: DisciplineCreateIn
) -> tuple[DisciplineCreatedDTO, Meta]:
    """Ручне відновлення пропущеного пункту ІНП: змінює склад переліку, тому скидає `planListConfirmed`."""

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        name = validated_discipline_name(loaded, body.name)
        discipline = ManualDiscipline(
            id=str(uuid.uuid4()), name=name, type=body.type, semester=row.semester, confirmed_present_in_inp=True
        )
        loaded.changes.manual_disciplines.append(discipline)
        loaded.changes.plan_list_confirmed = False
        save_changes(loaded)
        return Mutation(value=discipline.id, changed=True, affected_ids=[discipline.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return DisciplineCreatedDTO(discipline_id=str(result.value), mutation=mutation_dto(result)), response_meta


def add_group(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: GroupCreateIn
) -> tuple[GroupCreatedDTO, Meta]:
    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = discipline_or_404(loaded, discipline_id)
        name = validated_group_name(loaded, discipline.id, body.name)
        group = ManualGroup(id=str(uuid.uuid4()), discipline_id=discipline.id, name=name)
        loaded.changes.manual_groups.append(group)
        save_changes(loaded)
        return Mutation(value=group.id, changed=True, affected_ids=[group.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return GroupCreatedDTO(group_id=str(result.value), mutation=mutation_dto(result)), response_meta


def _minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def lesson_details(body: LessonCreateIn | ManualLesson, group_ids: list[str], week_limit: int) -> list[ErrorDetail]:
    """Перевірка стану заняття: спільна для `POST` і `PATCH` (читає лише поля, спільні для обох типів)."""
    details = []
    if not 1 <= body.day <= 7:
        details.append(detail("/day", "OUT_OF_RANGE", "День — від 1 (понеділок) до 7 (неділя)."))
    if _minutes(body.end_time) <= _minutes(body.start_time):
        details.append(detail("/endTime", "INCONSISTENT_VALUE", "Час завершення має бути пізнішим за час початку."))
    if not body.weeks:
        details.append(detail("/weeks", "REQUIRED", "Вкажіть тижні діапазоном або переліком номерів."))
    elif len(set(body.weeks)) != len(body.weeks):
        details.append(detail("/weeks", "DUPLICATE", "Тижні не повинні повторюватися."))
    for index, week in enumerate(body.weeks):
        if not 1 <= week <= week_limit:
            details.append(detail(f"/weeks/{index}", "OUT_OF_RANGE", f"Тиждень має бути від 1 до {week_limit}."))
    if body.type == "PRACTICE" and not group_ids:
        details.append(detail("/groupIds", "REQUIRED", "Вкажіть групу практичного заняття."))
    if body.type == "LECTURE" and group_ids:
        details.append(
            detail("/groupIds", "INCONSISTENT_VALUE", "Спільна лекція стосується всіх груп; групи не вказуються.")
        )
    if len(set(group_ids)) != len(group_ids):
        details.append(detail("/groupIds", "DUPLICATE", "Групи не повинні повторюватися."))
    return details


def unconfirm_groups(loaded: LoadedInput, group_ids: set[str]) -> None:
    """Скасовує підтвердження зачеплених груп (domain-model.md §3.4; api.md §6)."""
    loaded.changes.confirmed_group_ids = [g for g in loaded.changes.confirmed_group_ids if g not in group_ids]


def clear_no_scheduled_classes(loaded: LoadedInput, discipline_id: str) -> None:
    """Заняття в дисципліні скасовує явне «немає планових занять»."""
    loaded.changes.no_scheduled_classes_discipline_ids = [
        d for d in loaded.changes.no_scheduled_classes_discipline_ids if d != discipline_id
    ]


def add_lesson(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: LessonCreateIn
) -> tuple[LessonCreatedDTO, Meta]:
    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = discipline_or_404(loaded, discipline_id)
        group_ids = [str(g) for g in body.group_ids]

        details = lesson_details(body, group_ids, loaded.effective.effective_week_count)
        for index, group_id in enumerate(group_ids):
            group = loaded.effective.group(group_id)
            if group is None:
                raise not_found()
            if group.discipline_id != discipline.id:
                details.append(detail(f"/groupIds/{index}", "INVALID_REFERENCE", "Група належить іншій дисципліні."))
        if details:
            raise validation_failed(details, "Перевірте дані заняття.")

        lesson = ManualLesson(
            id=str(uuid.uuid4()),
            discipline_id=discipline.id,
            type=body.type,
            group_ids=group_ids,
            day=body.day,
            start_time=body.start_time,
            end_time=body.end_time,
            weeks=sorted(body.weeks),
            room=body.room,
            teacher=body.teacher,
        )
        loaded.changes.manual_lessons.append(lesson)
        # Додане заняття змінює склад занять: скасовує підтвердження зачеплених груп (практичне - своїх,
        # спільна лекція - усіх груп дисципліни) і явне «немає планових занять» (domain-model.md §3.3-§3.4).
        affected_groups = (
            {g.id for g in loaded.effective.groups_of(discipline.id)} if body.type == "LECTURE" else set(group_ids)
        )
        unconfirm_groups(loaded, affected_groups)
        clear_no_scheduled_classes(loaded, discipline.id)
        save_changes(loaded)
        return Mutation(value=lesson.id, changed=True, affected_ids=[lesson.id, discipline.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return LessonCreatedDTO(lesson_id=str(result.value), mutation=mutation_dto(result)), response_meta


def patch_discipline(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: DisciplinePatchIn
) -> tuple[MutationDTO, Meta]:
    """Тип і семестр дисципліни ІНП (api.md §6 PATCH /disciplines/{id}; епік 2 §6.6).

    Дисципліна шукається лише в ефективному наборі: запис, переведений в інший семестр, дає 404. На дисципліну —
    не більше одного запису змін кожного виду (наступний замінює попередній). Значення, що збігається з ефективним,
    — no-op. Зміна `semester` (включно з `null` → значення) змінює склад переліку й скидає `planListConfirmed`;
    зміна лише `type` — ні.
    """

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = discipline_or_404(loaded, discipline_id)
        changes = loaded.changes
        changed = False
        if "type" in body.model_fields_set and body.type != discipline.type and discipline.added_manually:
            # Ручна дисципліна повністю студентська: тип змінюється в самому записі, окремої правки немає.
            for manual in changes.manual_disciplines:
                if manual.id == discipline.id:
                    manual.type = body.type
                    break
            changed = True
        elif "type" in body.model_fields_set and body.type != discipline.type:
            changes.discipline_type_edits = [
                e for e in changes.discipline_type_edits if e.discipline_id != discipline.id
            ]
            changes.discipline_type_edits.append(DisciplineTypeEdit(discipline_id=discipline.id, type=body.type))
            changed = True
        if "semester" in body.model_fields_set and body.semester != discipline.semester:
            if discipline.added_manually:
                # Ручна дисципліна лише відновлює пункт ІНП цього семестру: інший семестр не дозволено (api.md §6).
                raise validation_failed(
                    [
                        detail(
                            "/semester", "INCONSISTENT_VALUE", "Семестр ручної дисципліни збігається з семестром сесії."
                        )
                    ]
                )
            changes.discipline_semester_edits = [
                e for e in changes.discipline_semester_edits if e.discipline_id != discipline.id
            ]
            changes.discipline_semester_edits.append(
                DisciplineSemesterEdit(discipline_id=discipline.id, semester=body.semester)
            )
            changes.plan_list_confirmed = False
            changed = True
        if not changed:
            return Mutation(value=None, changed=False, affected_ids=[])
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[discipline.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta
