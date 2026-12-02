"""Наслідки заміни опрацьованого файлу (US-05.2; data-model.md §8, §9; епік 8 §6.6).

Чиста функція: на вході замінюваний знімок, `WorkspaceChanges` і ефективний набір, на виході план — які залежні
правки, ручні сутності, зіставлення й рішення щодо дублів втрачаються. `apply_replacement` застосовує план до
`WorkspaceChanges` (кроки 4–6 §9). Знімки файлів не змінюються.

Залежність визначається за `id` записів знімка. Записи отримують нові `id` під час кожного розбору (`uuid4`),
тому після заміни правки до старих записів неможливо зіставити з новими: їх не зберігають, а студент підтверджує
втрату. Зіставлення записів за подібністю назв не виконується (AGENTS.md §6).

- Розклад: залежні правки й видалення його записів, зіставлення його курсів, рішення щодо дублів його записів,
  ручні заняття, прив'язані лише до його груп. Ручні групи й решта ручних занять незалежні.
- ІНП: правки типу й семестру його дисциплін, усі зіставлення цих дисциплін, ручні групи й заняття цих дисциплін;
  заміна ІНП скидає підтвердження переліку (api.md §6 `POST /input/confirm`).
"""

from collections.abc import Collection
from dataclasses import dataclass, field

from app.domain.effective import EffectiveInput, SourceFile
from app.schemas.workspace import DuplicateDecision, LessonPatch, WorkspaceChanges


@dataclass
class ReplacementPlan:
    edit_count: int = 0
    manual_entity_ids: list[str] = field(default_factory=list)
    mapping_discipline_ids: list[str] = field(default_factory=list)
    duplicate_decision_count: int = 0
    # Внутрішнє: що саме прибрати.
    record_ids: set[str] = field(default_factory=set)  # id записів знімка розкладу (групи, заняття, курси)
    dependent_edit_ids: set[str] = field(default_factory=set)  # записи, чия правка втрачається
    group_record_ids: set[str] = field(default_factory=set)
    course_record_ids: set[str] = field(default_factory=set)
    inp_discipline_ids: set[str] = field(default_factory=set)
    is_inp: bool = False

    @property
    def has_dependents(self) -> bool:
        return bool(
            self.edit_count or self.manual_entity_ids or self.mapping_discipline_ids or self.duplicate_decision_count
        )


def plan_replacement(file: SourceFile, changes: WorkspaceChanges) -> ReplacementPlan:
    """План наслідків заміни `file`; для файлу без знімка (FAILED) порожній."""
    plan = ReplacementPlan(is_inp=file.source_type == "INP")
    payload = file.payload
    if payload is None:
        return plan
    if plan.is_inp:
        _plan_inp(plan, payload, changes)
    else:
        _plan_schedule(plan, payload, changes)
    return plan


def _plan_schedule(plan: ReplacementPlan, payload: dict, changes: WorkspaceChanges) -> None:
    plan.course_record_ids = {r["id"] for r in payload.get("courses", [])}
    plan.group_record_ids = {r["id"] for r in payload.get("groups", [])}
    lesson_ids = {r["id"] for r in payload.get("lessons", [])}
    plan.record_ids = (
        plan.course_record_ids
        | plan.group_record_ids
        | lesson_ids
        | {r["id"] for r in payload.get("unresolvedRecords", [])}
    )
    editable = plan.group_record_ids | lesson_ids
    # Правка залежить від файлу, якщо стосується його запису або посилається на його групи (`groupIds` недійсні).
    plan.dependent_edit_ids = {e.record_id for e in changes.record_edits if e.record_id in editable} | _edits_with(
        changes, group_ids=plan.group_record_ids
    )
    plan.edit_count = len(plan.dependent_edit_ids) + sum(
        1 for s in changes.suppressed_records if s.record_id in editable
    )
    # Ручне заняття залежить від файлу, якщо всі його групи — групи цього файлу (інакше воно лишається з іншими).
    plan.manual_entity_ids = [
        m.id for m in changes.manual_lessons if m.group_ids and all(g in plan.group_record_ids for g in m.group_ids)
    ]
    plan.mapping_discipline_ids = [
        m.discipline_id for m in changes.mappings if plan.course_record_ids & set(m.course_record_ids)
    ]
    plan.duplicate_decision_count = sum(1 for d in changes.duplicate_decisions if _touches(d, plan.record_ids))


def _plan_inp(plan: ReplacementPlan, payload: dict, changes: WorkspaceChanges) -> None:
    plan.inp_discipline_ids = {r["id"] for r in payload.get("disciplines", [])}
    ids = plan.inp_discipline_ids
    plan.edit_count = sum(1 for e in changes.discipline_type_edits if e.discipline_id in ids) + sum(
        1 for e in changes.discipline_semester_edits if e.discipline_id in ids
    )
    removed_groups = [m.id for m in changes.manual_groups if m.discipline_id in ids]
    plan.manual_entity_ids = [*removed_groups, *(m.id for m in changes.manual_lessons if m.discipline_id in ids)]
    # Правка заняття з новою дисципліною ІНП або з видаленою ручною групою посилається на недійсний id.
    plan.dependent_edit_ids = _edits_with(changes, discipline_ids=ids, group_ids=removed_groups)
    plan.edit_count += len(plan.dependent_edit_ids)
    plan.mapping_discipline_ids = [m.discipline_id for m in changes.mappings if m.discipline_id in ids]


def _edits_with(
    changes: WorkspaceChanges, *, group_ids: Collection[str] = (), discipline_ids: Collection[str] = ()
) -> set[str]:
    """Записи, чия правка заняття посилається на дисципліну чи групу зі списків."""
    result = set()
    for edit in changes.record_edits:
        patch = edit.patch
        if not isinstance(patch, LessonPatch):
            continue
        if patch.discipline_id in discipline_ids or set(group_ids) & set(patch.group_ids or []):
            result.add(edit.record_id)
    return result


def _touches(decision: DuplicateDecision, record_ids: set[str]) -> bool:
    return bool(record_ids & set(decision.record_ids))


def apply_replacement(
    plan: ReplacementPlan, changes: WorkspaceChanges, effective: EffectiveInput, file_id: str
) -> None:
    """Кроки 4–6 §9: прибирає залежне, зберігає незалежне, скасовує підтвердження зачеплених груп і зіставлень.

    `effective` — ефективний набір до заміни: за ним визначаються групи зачеплених дисциплін.
    """
    removed_manual = set(plan.manual_entity_ids)
    removed_groups = {m.id for m in changes.manual_groups if m.id in removed_manual}
    changes.manual_groups = [m for m in changes.manual_groups if m.id not in removed_manual]
    changes.manual_lessons = [m for m in changes.manual_lessons if m.id not in removed_manual]
    for lesson in changes.manual_lessons:  # посилання на групи замінюваного файлу втрачають сенс
        lesson.group_ids = [g for g in lesson.group_ids if g not in plan.group_record_ids and g not in removed_groups]

    affected_disciplines = set(plan.mapping_discipline_ids) | plan.inp_discipline_ids
    changes.mappings = [m for m in changes.mappings if m.discipline_id not in set(plan.mapping_discipline_ids)]
    if plan.is_inp:
        changes.discipline_type_edits = [
            e for e in changes.discipline_type_edits if e.discipline_id not in plan.inp_discipline_ids
        ]
        changes.discipline_semester_edits = [
            e for e in changes.discipline_semester_edits if e.discipline_id not in plan.inp_discipline_ids
        ]
        changes.no_scheduled_classes_discipline_ids = [
            d for d in changes.no_scheduled_classes_discipline_ids if d not in plan.inp_discipline_ids
        ]
        changes.record_edits = [e for e in changes.record_edits if e.record_id not in plan.dependent_edit_ids]
        changes.plan_list_confirmed = False
    else:
        changes.record_edits = [
            e for e in changes.record_edits if e.record_id not in plan.record_ids | plan.dependent_edit_ids
        ]
        changes.suppressed_records = [s for s in changes.suppressed_records if s.record_id not in plan.record_ids]
        changes.duplicate_decisions = [d for d in changes.duplicate_decisions if not _touches(d, plan.record_ids)]
    changes.period_confirmations = [p for p in changes.period_confirmations if p.get("fileId") != file_id]

    # Підтвердження груп, яких торкнулася заміна: групи файлу, видалені ручні групи й усі групи зачеплених
    # дисциплін (їхній склад обов'язкових занять, зокрема спільних лекцій, змінився).
    unconfirmed = (
        plan.group_record_ids
        | removed_groups
        | {g.id for g in effective.groups if g.discipline_id in affected_disciplines}
    )
    changes.confirmed_group_ids = [g for g in changes.confirmed_group_ids if g not in unconfirmed]
