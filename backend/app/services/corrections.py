"""Виправлення й видалення ручних груп і занять (Епік 8, 8.1; api.md §6; епік §5, §6, §14).

Правки ручних записів застосовуються на місці в `WorkspaceChanges.manual_*`; імена виправлених полів зберігаються
в `edited_fields` і повертаються як `provenance.manuallyEditedFields`. Імпортовані записи (`recordEdits`,
`suppressedRecords`) — частина 8.2: їхні id тут не знаходяться (404). Валідацію заняття й назви групи
повторно використано з `services/manual.py`.
"""

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.domain.period import effective_week_count
from app.schemas.common import Meta, MutationDTO
from app.schemas.corrections import GroupPatchIn, LessonPatchIn
from app.schemas.errors import ErrorDetail
from app.schemas.workspace import ManualGroup, ManualLesson
from app.services.access import Mutation, run_mutation
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import LoadedInput, load_input, save_changes
from app.services.manual import clear_no_scheduled_classes, lesson_details, unconfirm_groups, validated_group_name
from app.services.mutations import mutation_dto

REASON = "PARSING_ERROR"
_NOOP = Mutation(value=None, changed=False, affected_ids=[])

# Поле LessonPatch у моделі → ім'я в API (`manuallyEditedFields`).
_PATCH_FIELDS = {
    "discipline_id": "disciplineId",
    "type": "type",
    "group_ids": "groupIds",
    "day": "day",
    "start_time": "startTime",
    "end_time": "endTime",
    "weeks": "weeks",
}


def _check_delete_query(reason: str | None) -> None:
    if reason is None:
        raise validation_failed([detail("/reason", "REQUIRED", "Вкажіть причину видалення: PARSING_ERROR.")])
    if reason != REASON:
        raise validation_failed([detail("/reason", "INVALID_FORMAT", "Дозволена причина видалення — PARSING_ERROR.")])


def _require_confirmation(confirm: bool) -> None:
    if not confirm:
        raise ApiError(409, "CORRECTION_CONFIRMATION_REQUIRED", "Видалення потребує підтвердження (confirm=true).")


def _manual_group_or_404(loaded: LoadedInput, group_id: str) -> ManualGroup:
    manual = next((g for g in loaded.changes.manual_groups if g.id == group_id), None)
    if manual is None or loaded.effective.group(group_id) is None:
        raise not_found()
    return manual


def _manual_lesson_or_404(loaded: LoadedInput, lesson_id: str) -> ManualLesson:
    manual = next((x for x in loaded.changes.manual_lessons if x.id == lesson_id), None)
    if manual is None or loaded.effective.lesson(lesson_id) is None:
        raise not_found()
    return manual


def _differs(field_name: str, new: object, old: object) -> bool:
    # Склад груп — множина: інший порядок `groupIds` не є виправленням (рев'ю PR #177, п. 4).
    if field_name == "group_ids":
        return set(new) != set(old)  # type: ignore[call-overload]
    return new != old


def _mark_edited(edited: list[str], fields: list[str]) -> None:
    edited.extend(f for f in fields if f not in edited)


def patch_group(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, group_id: str, body: GroupPatchIn
) -> tuple[MutationDTO, Meta]:
    """Перейменування групи. Та сама назва — no-op; підтвердження групи не скасовується (епік §6.3)."""

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        manual = _manual_group_or_404(loaded, group_id)
        name = validated_group_name(loaded, manual.discipline_id, body.name, exclude_group_id=manual.id)
        if name == manual.name:
            return _NOOP
        manual.name = name
        _mark_edited(manual.edited_fields, ["name"])
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[manual.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


def delete_group(
    db: Session,
    raw_session_id: str | None,
    raw_if_match: str | None,
    group_id: str,
    reason: str | None,
    confirm: bool,
) -> tuple[MutationDTO, Meta]:
    """Видалення помилково доданої групи. Спільні лекції лишаються; практичне без груп видаляється разом із нею."""

    def action(row: SessionRow) -> Mutation:
        _check_delete_query(reason)
        loaded = load_input(db, row)
        manual = _manual_group_or_404(loaded, group_id)
        _require_confirmation(confirm)

        removed_lessons: list[str] = []
        kept: list[ManualLesson] = []
        for lesson in loaded.changes.manual_lessons:
            if manual.id in lesson.group_ids:
                lesson.group_ids = [g for g in lesson.group_ids if g != manual.id]
                if lesson.type == "PRACTICE" and not lesson.group_ids:
                    removed_lessons.append(lesson.id)
                    continue
            kept.append(lesson)
        loaded.changes.manual_lessons = kept
        loaded.changes.manual_groups = [g for g in loaded.changes.manual_groups if g.id != manual.id]
        unconfirm_groups(loaded, {manual.id})
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[manual.id, *removed_lessons])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


def patch_lesson(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, lesson_id: str, body: LessonPatchIn
) -> tuple[MutationDTO, Meta]:
    """Правка ручного заняття: перевіряється весь отриманий стан (епік §6.2), patch застосовується цілком або ніяк."""

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        manual = _manual_lesson_or_404(loaded, lesson_id)
        effective = loaded.effective
        before = effective.lesson(manual.id)
        assert before is not None  # гарантує _manual_lesson_or_404
        sent = body.model_fields_set

        new_type = body.type if "type" in sent and body.type else manual.type
        group_ids = (
            [str(g) for g in body.group_ids]
            if "group_ids" in sent and body.group_ids is not None
            else list(manual.group_ids)
        )

        details: list[ErrorDetail] = []
        new_discipline = manual.discipline_id
        if "discipline_id" in sent:
            target = effective.discipline(str(body.discipline_id))
            if new_type != "LECTURE":
                details.append(detail("/disciplineId", "INVALID_REFERENCE", "Дисципліну змінює лише спільна лекція."))
            elif target is None:
                details.append(detail("/disciplineId", "INVALID_REFERENCE", "Дисципліну не знайдено."))
            else:
                new_discipline = target.id

        candidate = manual.model_copy(
            update={
                "type": new_type,
                "day": body.day if "day" in sent and body.day is not None else manual.day,
                "start_time": body.start_time if "start_time" in sent and body.start_time else manual.start_time,
                "end_time": body.end_time if "end_time" in sent and body.end_time else manual.end_time,
                "weeks": body.weeks if "weeks" in sent and body.weeks is not None else list(manual.weeks),
            }
        )
        # Межа тижнів: власні тижні ручного заняття її не розширюють (епік §14 п. 5).
        week_limit = effective_week_count(row.week_count, (x.weeks for x in effective.lessons if x.id != manual.id))
        details += lesson_details(candidate, group_ids, week_limit)
        if "group_ids" in sent:
            for index, group_id in enumerate(group_ids):
                group = effective.group(group_id)
                if group is None:
                    raise not_found()
                if group.discipline_id != new_discipline:
                    details.append(
                        detail(f"/groupIds/{index}", "INVALID_REFERENCE", "Група належить іншій дисципліні.")
                    )
        if details:
            raise validation_failed(details, "Перевірте дані заняття.")

        new_values = {
            "discipline_id": new_discipline,
            "type": new_type,
            "group_ids": [] if new_type == "LECTURE" else group_ids,
            "day": candidate.day,
            "start_time": candidate.start_time,
            "end_time": candidate.end_time,
            "weeks": sorted(candidate.weeks),
        }
        changed = [f for f in _PATCH_FIELDS if f in sent and _differs(f, new_values[f], getattr(manual, f))]
        if not changed:
            return _NOOP
        for field_name in changed:
            setattr(manual, field_name, new_values[field_name])
        if new_type == "LECTURE":
            manual.group_ids = []
        _mark_edited(manual.edited_fields, [_PATCH_FIELDS[f] for f in changed])

        # Зміна складу чи часу скасовує підтвердження груп до і після (спільна лекція — усіх груп старої й нової
        # дисципліни); `before.group_ids` для лекції вже містить усі групи старої дисципліни.
        affected = set(before.group_ids)
        affected |= {g.id for g in effective.groups_of(new_discipline)} if new_type == "LECTURE" else set(group_ids)
        unconfirm_groups(loaded, affected)
        clear_no_scheduled_classes(loaded, new_discipline)
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[manual.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


def delete_lesson(
    db: Session,
    raw_session_id: str | None,
    raw_if_match: str | None,
    lesson_id: str,
    reason: str | None,
    confirm: bool,
) -> tuple[MutationDTO, Meta]:
    """Видалення помилково доданого заняття; скасовує підтвердження груп, яких воно стосувалося."""

    def action(row: SessionRow) -> Mutation:
        _check_delete_query(reason)
        loaded = load_input(db, row)
        manual = _manual_lesson_or_404(loaded, lesson_id)
        _require_confirmation(confirm)
        before = loaded.effective.lesson(manual.id)
        assert before is not None  # гарантує _manual_lesson_or_404
        loaded.changes.manual_lessons = [x for x in loaded.changes.manual_lessons if x.id != manual.id]
        unconfirm_groups(loaded, set(before.group_ids))
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[manual.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta
