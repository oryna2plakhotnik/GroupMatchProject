"""Ручне додавання груп і занять (US-09.2; api.md §6; епік §5.4).

Ручні сутності зберігаються у WorkspaceChanges. Валідація — тут, а не у frontend чи БД.
"""
import uuid

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.schemas.common import Meta, MutationDTO
from app.schemas.errors import ErrorDetail
from app.schemas.manual import GroupCreatedDTO, GroupCreateIn, LessonCreatedDTO, LessonCreateIn
from app.schemas.workspace import ManualGroup, ManualLesson
from app.services.access import Mutation, run_mutation
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import LoadedInput, load_input, save_changes

MAX_GROUP_NAME = 100


def _discipline_or_404(loaded: LoadedInput, raw_discipline_id: str):
    discipline = loaded.effective.discipline(raw_discipline_id)
    if discipline is None:
        # Чужа, невідома дисципліна або запис іншого семестру не розкриваються (api.md §2).
        raise not_found()
    return discipline


def _mutation_dto(result: Mutation) -> MutationDTO:
    return MutationDTO(changed=result.changed, affected_entity_ids=result.affected_ids, result_reset=False)


def normalize_group_name(name: str) -> str:
    return " ".join(name.split())


def add_group(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: GroupCreateIn
) -> tuple[GroupCreatedDTO, Meta]:
    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = _discipline_or_404(loaded, discipline_id)
        name = normalize_group_name(body.name)
        if not name:
            raise validation_failed([detail("/name", "REQUIRED", "Вкажіть назву групи.")])
        if len(name) > MAX_GROUP_NAME:
            raise validation_failed([detail("/name", "OUT_OF_RANGE", "Назва групи — до 100 символів.")])
        key = name.casefold()
        if any(g.name.casefold() == key for g in loaded.effective.groups_of(discipline.id)):
            raise ApiError(409, "GROUP_NAME_CONFLICT", "Група з такою назвою вже є в дисципліні.")
        group = ManualGroup(id=str(uuid.uuid4()), discipline_id=discipline.id, name=name)
        loaded.changes.manual_groups.append(group)
        save_changes(loaded)
        return Mutation(value=group.id, changed=True, affected_ids=[group.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return GroupCreatedDTO(group_id=str(result.value), mutation=_mutation_dto(result)), response_meta


def _minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def _lesson_details(body: LessonCreateIn, group_ids: list[str], week_limit: int) -> list[ErrorDetail]:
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


def add_lesson(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: LessonCreateIn
) -> tuple[LessonCreatedDTO, Meta]:
    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = _discipline_or_404(loaded, discipline_id)
        group_ids = [str(g) for g in body.group_ids]

        details = _lesson_details(body, group_ids, loaded.effective.effective_week_count)
        for index, group_id in enumerate(group_ids):
            group = loaded.effective.group(group_id)
            if group is None:
                raise not_found()
            if group.discipline_id != discipline.id:
                details.append(
                    detail(f"/groupIds/{index}", "INVALID_REFERENCE", "Група належить іншій дисципліні.")
                )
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
        save_changes(loaded)
        return Mutation(value=lesson.id, changed=True, affected_ids=[lesson.id, discipline.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return LessonCreatedDTO(lesson_id=str(result.value), mutation=_mutation_dto(result)), response_meta
