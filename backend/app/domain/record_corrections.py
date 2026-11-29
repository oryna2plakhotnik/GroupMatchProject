"""Крок 5 ефективного набору: правки й видалення імпортованих записів (data-model.md §7, §8; епік 8 §6.1, §6.2).

Чиста функція: на вході записи розкладів після зіставлення (кроки 3–4), правки й видалення, на виході ті самі
записи з правками. Знімки джерел не змінюються. Правка запису, якого вже немає (наприклад, після заміни файлу),
ігнорується. Видалення переважає над правкою.

Видалення групи прибирає її з практичних занять; практичне без груп видаляється разом із нею, а спільні лекції
лишаються (api.md §6 `DELETE /groups/{id}`).
"""

from collections.abc import Collection, Sequence
from dataclasses import replace

from app.domain.schedule_records import ImportedGroup, ImportedLesson, ScheduleRecords
from app.schemas.workspace import GroupPatch, LessonPatch, RecordEdit, SuppressedRecord


def apply_record_corrections(
    records: ScheduleRecords,
    edits: Sequence[RecordEdit],
    suppressed: Sequence[SuppressedRecord],
    discipline_ids: Collection[str],
) -> ScheduleRecords:
    if not edits and not suppressed:
        return records
    removed = {(s.record_type, s.record_id) for s in suppressed}
    removed_groups = {record_id for record_type, record_id in removed if record_type == "GROUP"}
    group_patches = {e.record_id: e.patch for e in edits if e.record_type == "GROUP"}
    lesson_patches = {e.record_id: e.patch for e in edits if e.record_type == "LESSON"}

    groups = [_edited_group(g, group_patches.get(g.id)) for g in records.groups if ("GROUP", g.id) not in removed]
    lessons = []
    for lesson in records.lessons:
        if ("LESSON", lesson.id) in removed:
            continue
        lesson = _edited_lesson(lesson, lesson_patches.get(lesson.id))
        member_ids = tuple(g for g in lesson.group_record_ids if g not in removed_groups)
        if lesson.type == "PRACTICE" and lesson.group_record_ids and not member_ids:
            # Сервіс уже записує таке заняття в `suppressedRecords` явно; тут це захист для даних, збережених іншим
            # шляхом (наприклад, групу видалено, а правку складу груп збережено раніше).
            continue  # практичне без груп видаляється разом із ними
        if member_ids != lesson.group_record_ids:
            lesson = replace(lesson, group_record_ids=member_ids)
        if lesson.discipline_id in discipline_ids:
            lessons.append(lesson)
    return replace(records, groups=groups, lessons=lessons)


def _edited_group(group: ImportedGroup, patch: GroupPatch | LessonPatch | None) -> ImportedGroup:
    if not isinstance(patch, GroupPatch) or patch.name is None:
        return group
    return replace(group, name=patch.name, edited_fields=("name",))


def _edited_lesson(lesson: ImportedLesson, patch: GroupPatch | LessonPatch | None) -> ImportedLesson:
    if not isinstance(patch, LessonPatch):
        return lesson
    values = patch.model_dump(exclude_none=True)
    new_type = values.get("type", lesson.type)
    if new_type == "LECTURE":
        group_ids: tuple[str, ...] = ()  # групи спільної лекції — усі групи дисципліни (визначає ефективний набір)
    else:
        group_ids = tuple(values["group_ids"]) if "group_ids" in values else lesson.group_record_ids
    return replace(
        lesson,
        discipline_id=values.get("discipline_id", lesson.discipline_id),
        type=new_type,
        group_record_ids=group_ids,
        day=values.get("day", lesson.day),
        start_time=values.get("start_time", lesson.start_time),
        end_time=values.get("end_time", lesson.end_time),
        weeks=list(values["weeks"]) if "weeks" in values else lesson.weeks,
        edited_fields=tuple(patch.model_dump(by_alias=True, exclude_none=True)),
    )
