"""Крок 4 ефективного набору: обʼєднання груп за рішенням `MERGE_SAME` (data-model.md §7, §8; епік 4 §6.4).

Чиста функція: на вході записи розкладів і рішення студента, на виході ті самі записи, де групи, названі в рішенні
`MERGE_SAME`, стали однією групою. Знімки джерел не змінюються, походження зберігається в `also_from`.

- Канонічна група — перша за порядком записів; її id лишається в ефективному вході, id решти зіставляє `group_merges`.
- Обʼєднуються лише записи, які досі є дублем (`is_duplicate_cluster`): перейменований, видалений чи записаний в одному
  файлі запис не обʼєднується мовчки.
- Усі заняття записів стають заняттями канонічної групи. Практичні заняття з різних файлів, що збігаються за всіма
  полями (тип, групи, день, час, тижні, аудиторія, викладач), зводяться в одне; невідомі день, час чи тижні заняття
  не зводять (вони не доводять збігу, data-model.md §6.3.1).
- Спільні лекції з різних файлів зводяться окремо й без рішення студента (`collapse_identical_lectures`, §14 п. 24).
- `KEEP_DISTINCT` і рішення `LESSON` записи не змінюють.
"""

from collections.abc import Sequence
from dataclasses import replace

from app.domain.schedule_records import (
    ImportedGroup,
    ImportedLesson,
    ScheduleRecords,
    UnresolvedRecord,
    is_duplicate_cluster,
)
from app.schemas.workspace import DuplicateDecision


def apply_duplicate_merges(records: ScheduleRecords, decisions: Sequence[DuplicateDecision]) -> ScheduleRecords:
    merges = _group_merges(records.groups, decisions)
    if not merges:
        return records

    members: dict[str, list[ImportedGroup]] = {}
    for group in records.groups:
        members.setdefault(merges.get(group.id, group.id), []).append(group)
    groups = [
        replace(canonical, also_from=tuple(rest)) if rest else canonical
        for canonical, rest in ((cluster[0], cluster[1:]) for cluster in members.values())
        if canonical.id not in merges
    ]
    lessons = _collapse_identical([_remap_lesson(x, merges) for x in records.lessons])
    unresolved = [_remap_unresolved(x, merges) for x in records.unresolved]
    return replace(records, groups=groups, lessons=lessons, unresolved=unresolved, group_merges=merges)


def _group_merges(groups: Sequence[ImportedGroup], decisions: Sequence[DuplicateDecision]) -> dict[str, str]:
    """Поглинений запис → канонічний, лише для рішень `GROUP`/`MERGE_SAME`, що досі описують дубль."""
    by_id = {g.id: g for g in groups}
    order = {g.id: index for index, g in enumerate(groups)}
    merges: dict[str, str] = {}
    for decision in decisions:
        if decision.record_type != "GROUP" or decision.decision != "MERGE_SAME":
            continue
        present = sorted((by_id[i] for i in set(decision.record_ids) if i in by_id), key=lambda g: order[g.id])
        if len(present) < 2 or not is_duplicate_cluster([(g.discipline_id, g.name, g.file_id) for g in present]):
            continue
        canonical = present[0]
        merges.update({g.id: canonical.id for g in present[1:]})
    return merges


def _remap_lesson(lesson: ImportedLesson, merges: dict[str, str]) -> ImportedLesson:
    if not any(g in merges for g in lesson.group_record_ids):
        return lesson
    remapped = tuple(dict.fromkeys(merges.get(g, g) for g in lesson.group_record_ids))
    return replace(lesson, group_record_ids=remapped)


def _remap_unresolved(record: UnresolvedRecord, merges: dict[str, str]) -> UnresolvedRecord:
    if not any(g in merges for g in record.group_ids):
        return record
    return replace(record, group_ids=list(dict.fromkeys(merges.get(g, g) for g in record.group_ids)))


def collapse_identical_lectures(records: ScheduleRecords) -> ScheduleRecords:
    """Спільні лекції з різних файлів, що збігаються за всіма полями, стають однією (§14 п. 24).

    Лекція належить усім групам дисципліни, тож рішення студента не потрібне. Будь-яка відмінність (день, час, тижні,
    аудиторія, викладач) лишає обидві лекції; невідомі день, час чи тижні заняття не зводять."""
    if not any(x.type == "LECTURE" for x in records.lessons):
        return records
    return replace(records, lessons=_collapse_identical(records.lessons, "LECTURE"))


def _collapse_identical(lessons: list[ImportedLesson], lesson_type: str = "PRACTICE") -> list[ImportedLesson]:
    """Однакові заняття типу `lesson_type` з різних файлів → одне з джерелами всіх; решта лишається як є."""
    kept: list[ImportedLesson] = []
    by_key: dict[tuple[object, ...], int] = {}
    for lesson in lessons:
        key = _identity(lesson, lesson_type)
        index = by_key.get(key) if key is not None else None
        if index is not None and kept[index].file_id != lesson.file_id:
            first = kept[index]
            kept[index] = replace(first, also_from=(*first.also_from, lesson))
            continue
        if key is not None:
            by_key.setdefault(key, len(kept))
        kept.append(lesson)
    return kept


def _identity(lesson: ImportedLesson, lesson_type: str) -> tuple[object, ...] | None:
    """Ключ «абсолютно однакового» заняття: дисципліна, групи (для практичних), день, початок, кінець, тижні,
    аудиторія, викладач і стан підтвердження періоду; `None`, якщо заняття не зводиться (інший тип, невідомі день,
    час чи тижні)."""
    if lesson.type != lesson_type:
        return None
    if lesson_type == "PRACTICE" and not lesson.group_record_ids:
        return None
    if lesson.day is None or lesson.start_time is None or lesson.end_time is None or not lesson.weeks:
        return None
    return (
        lesson.discipline_id,
        frozenset(lesson.group_record_ids),
        lesson.day,
        lesson.start_time,
        lesson.end_time,
        tuple(sorted(lesson.weeks)),
        lesson.room,
        lesson.teacher,
        lesson.period_confirmed,
    )
