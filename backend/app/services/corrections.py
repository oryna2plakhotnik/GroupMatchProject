"""Виправлення й видалення груп і занять (Епік 8, 8.1–8.2; api.md §6; епік §5, §6, §14).

Ручні записи правляться на місці в `WorkspaceChanges.manual_*`; імена виправлених полів зберігаються в
`edited_fields` і повертаються як `provenance.manuallyEditedFields`. Імпортовані записи розкладів правляться через
`recordEdits` (один `RecordEdit` на запис), видаляються через `suppressedRecords`; знімок джерела не змінюється, а
правки застосовує крок 5 ефективного набору (`domain/record_corrections.py`). Валідацію заняття й назви групи
повторно використано з `services/manual.py`.
"""

from typing import Any

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.domain.effective import Group, Lesson
from app.domain.period import effective_week_count
from app.schemas.common import Meta, MutationDTO
from app.schemas.corrections import GroupPatchIn, LessonPatchIn
from app.schemas.errors import ErrorDetail
from app.schemas.workspace import (
    GroupPatch,
    LessonPatch,
    ManualGroup,
    ManualLesson,
    RecordEdit,
    SuppressedRecord,
    WorkspaceChanges,
)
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


def _group_or_404(loaded: LoadedInput, group_id: str) -> Group:
    group = loaded.effective.group(group_id)
    if group is None:
        raise not_found()
    return group


def _manual_group(loaded: LoadedInput, group_id: str) -> ManualGroup | None:
    """Ручна група; `None` — імпортована (її правки й видалення зберігаються окремо від знімка)."""
    return next((g for g in loaded.changes.manual_groups if g.id == group_id), None)


def _record_ids(entity: Group | Lesson) -> list[str]:
    """Записи-джерела імпортованої сутності: після `MERGE_SAME` у групи чи заняття їх кілька (data-model.md §8)."""
    return [s.record_id for s in entity.sources] or [entity.id]


def _differs(field_name: str, new: Any, old: Any) -> bool:
    # Склад груп — множина: інший порядок `groupIds` не є виправленням (рев'ю PR #177, п. 4).
    if field_name == "group_ids":
        return set(new) != set(old)
    return new != old


def _mark_edited(edited: list[str], fields: list[str]) -> None:
    edited.extend(f for f in fields if f not in edited)


def _merge_edit(changes: WorkspaceChanges, record_type: str, record_id: str, fields: dict[str, Any]) -> None:
    """Додає поля до `RecordEdit` запису (один на запис, епік §6.1) або створює його."""
    existing = next(
        (e for e in changes.record_edits if e.record_type == record_type and e.record_id == record_id), None
    )
    merged = {**(existing.patch.model_dump(exclude_none=True) if existing else {}), **fields}
    patch: GroupPatch | LessonPatch = (
        GroupPatch.model_validate(merged) if record_type == "GROUP" else LessonPatch.model_validate(merged)
    )
    if existing is not None:
        existing.patch = patch
    else:
        changes.record_edits.append(RecordEdit(record_type=record_type, record_id=record_id, patch=patch))  # type: ignore[arg-type]


def _suppress(changes: WorkspaceChanges, record_type: str, record_id: str) -> None:
    """Видалення помилково розпізнаного запису; правка цього запису втрачає сенс і прибирається."""
    changes.record_edits = [
        e for e in changes.record_edits if not (e.record_type == record_type and e.record_id == record_id)
    ]
    if not any(s.record_type == record_type and s.record_id == record_id for s in changes.suppressed_records):
        changes.suppressed_records.append(
            SuppressedRecord(record_type=record_type, record_id=record_id, reason=REASON)  # type: ignore[arg-type]
        )


def _source_max_week(loaded: LoadedInput, file_id: str, record_id: str) -> int:
    """Найбільший тиждень вихідного запису заняття у знімку джерела (api.md §6 `PATCH /lessons/{id}`)."""
    for source in loaded.sources:
        if source.id == file_id and source.payload is not None:
            for record in source.payload.get("lessons", []):
                if record["id"] == record_id:
                    return max(record.get("weeks") or [0])
    return 0


def patch_group(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, group_id: str, body: GroupPatchIn
) -> tuple[MutationDTO, Meta]:
    """Перейменування групи. Та сама назва — no-op; підтвердження групи не скасовується (епік §6.3)."""

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        group = _group_or_404(loaded, group_id)
        manual = _manual_group(loaded, group.id)
        name = validated_group_name(loaded, group.discipline_id, body.name, exclude_group_id=group.id)
        if name == group.name:
            return _NOOP
        if manual is not None:
            manual.name = name
            _mark_edited(manual.edited_fields, ["name"])
        else:
            # Обʼєднана група: однакова назва в усіх записах, інакше обʼєднання розпалося б (data-model.md §8).
            for record_id in _record_ids(group):
                _merge_edit(loaded.changes, "GROUP", record_id, {"name": name})
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[group.id])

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
    """Видалення помилково розпізнаної чи доданої групи; практичне без груп зникає разом із нею, лекції лишаються."""

    def action(row: SessionRow) -> Mutation:
        _check_delete_query(reason)
        loaded = load_input(db, row)
        group = _group_or_404(loaded, group_id)
        manual = _manual_group(loaded, group.id)
        _require_confirmation(confirm)

        removed_lessons: list[str] = []
        kept = []
        # Ручні заняття могли посилатися на поглинений запис обʼєднаної групи (`MERGE_SAME`).
        member_ids = {group.id, *_record_ids(group)}
        for lesson in loaded.changes.manual_lessons:
            if member_ids & set(lesson.group_ids):
                lesson.group_ids = [g for g in lesson.group_ids if g not in member_ids]
                if lesson.type == "PRACTICE" and not lesson.group_ids:
                    removed_lessons.append(lesson.id)
                    continue
            kept.append(lesson)
        loaded.changes.manual_lessons = kept
        if manual is not None:
            loaded.changes.manual_groups = [g for g in loaded.changes.manual_groups if g.id != group.id]
        else:
            for record_id in _record_ids(group):
                _suppress(loaded.changes, "GROUP", record_id)
            for item in loaded.effective.lessons:
                if item.added_manually or item.type != "PRACTICE" or group.id not in item.group_ids:
                    continue
                if all(g == group.id for g in item.group_ids):
                    for record_id in _record_ids(item):
                        _suppress(loaded.changes, "LESSON", record_id)
                    removed_lessons.append(item.id)
        unconfirm_groups(loaded, {group.id})
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[group.id, *removed_lessons])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


def patch_lesson(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, lesson_id: str, body: LessonPatchIn
) -> tuple[MutationDTO, Meta]:
    """Правка заняття: перевіряється весь отриманий стан (епік §6.2), patch застосовується цілком або ніяк.

    Невідомі поля імпортованого заняття (день, час, тижні) не заповнюються припущеннями: для перевірки пари
    часу вони замінюються нейтральними значеннями, а в збереженні лишаються невідомими.
    """

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        effective = loaded.effective
        before = effective.lesson(lesson_id)
        if before is None:
            raise not_found()
        manual = next((x for x in loaded.changes.manual_lessons if x.id == lesson_id), None)
        sent = body.model_fields_set

        new_type = body.type if "type" in sent and body.type else before.type
        if new_type is None:
            raise validation_failed([detail("/type", "REQUIRED", "Вкажіть тип заняття.")], "Перевірте дані заняття.")
        current_groups = [] if before.type == "LECTURE" else list(before.group_ids)
        group_ids = (
            [str(g) for g in body.group_ids] if "group_ids" in sent and body.group_ids is not None else current_groups
        )

        details: list[ErrorDetail] = []
        new_discipline = before.discipline_id
        if "discipline_id" in sent:
            target = effective.discipline(str(body.discipline_id))
            if new_type != "LECTURE":
                details.append(detail("/disciplineId", "INVALID_REFERENCE", "Дисципліну змінює лише спільна лекція."))
            elif target is None:
                details.append(detail("/disciplineId", "INVALID_REFERENCE", "Дисципліну не знайдено."))
            else:
                new_discipline = target.id

        candidate = ManualLesson(
            id=before.id,
            discipline_id=new_discipline,
            type=new_type,  # type: ignore[arg-type]
            group_ids=group_ids,
            day=body.day if "day" in sent and body.day is not None else (before.day or 1),
            start_time=(
                body.start_time if "start_time" in sent and body.start_time else (before.start_time or "00:00")
            ),
            end_time=body.end_time if "end_time" in sent and body.end_time else (before.end_time or "23:59"),
            weeks=body.weeks if "weeks" in sent and body.weeks is not None else list(before.weeks or [1]),
            room=None,
            teacher=None,
        )
        # Межа тижнів: власні тижні ручного заняття її не розширюють; для імпортованого додається найбільший
        # тиждень його вихідного запису (епік §14 п. 5).
        week_limit = effective_week_count(row.week_count, (x.weeks for x in effective.lessons if x.id != before.id))
        if manual is None and before.sources:
            source = before.sources[0]
            week_limit = max(week_limit, _source_max_week(loaded, source.file_id, source.record_id))
        found = lesson_details(candidate, group_ids, week_limit)
        # Заглушки невідомого часу не є фактичними значеннями: пару часу перевіряємо, лише коли відомі обидва.
        start_known = ("start_time" in sent and body.start_time is not None) or before.start_time is not None
        end_known = ("end_time" in sent and body.end_time is not None) or before.end_time is not None
        if not (start_known and end_known):
            found = [d for d in found if d.path != "/endTime"]
        details += found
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
        current = {
            "discipline_id": before.discipline_id,
            "type": before.type,
            "group_ids": current_groups,
            "day": before.day,
            "start_time": before.start_time,
            "end_time": before.end_time,
            "weeks": sorted(before.weeks) if before.weeks is not None else None,
        }
        changed = [f for f in _PATCH_FIELDS if f in sent and _differs(f, new_values[f], current[f])]
        if not changed:
            return _NOOP
        if manual is not None:
            for field_name in changed:
                setattr(manual, field_name, new_values[field_name])
            _mark_edited(manual.edited_fields, [_PATCH_FIELDS[f] for f in changed])
        else:
            # Заняття, зведене з кількох файлів, правиться в усіх записах, щоб вони лишились однаковими.
            for record_id in _record_ids(before):
                _merge_edit(loaded.changes, "LESSON", record_id, {f: new_values[f] for f in changed})

        # Зміна складу чи часу скасовує підтвердження груп до і після (спільна лекція — усіх груп старої й нової
        # дисципліни); `before.group_ids` для лекції вже містить усі групи старої дисципліни.
        affected = set(before.group_ids)
        affected |= {g.id for g in effective.groups_of(new_discipline)} if new_type == "LECTURE" else set(group_ids)
        unconfirm_groups(loaded, affected)
        clear_no_scheduled_classes(loaded, new_discipline)
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[before.id])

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
    """Видалення помилково розпізнаного чи доданого заняття; скасовує підтвердження груп, яких воно стосувалося."""

    def action(row: SessionRow) -> Mutation:
        _check_delete_query(reason)
        loaded = load_input(db, row)
        before = loaded.effective.lesson(lesson_id)
        if before is None:
            raise not_found()
        _require_confirmation(confirm)
        if any(x.id == before.id for x in loaded.changes.manual_lessons):
            loaded.changes.manual_lessons = [x for x in loaded.changes.manual_lessons if x.id != before.id]
        else:
            for record_id in _record_ids(before):
                _suppress(loaded.changes, "LESSON", record_id)
        unconfirm_groups(loaded, set(before.group_ids))
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[before.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta
