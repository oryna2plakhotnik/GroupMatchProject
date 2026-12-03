"""Підтвердження даних до аналізу: група, відсутність планових занять, перелік дисциплін (епік 2 §6.1–§6.3; api.md §6).

Стани зберігаються у WorkspaceChanges. Усі мутації — лише через `run_mutation` (ревізія, блокування, строк дії);
помилка відкочує транзакцію, тому відмова ревізію не змінює. Повтор того самого значення — no-op (`changed = false`).
"""

from dataclasses import dataclass
from typing import Literal, cast

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.domain.effective import Group, PlanListSummary, is_duplicate_candidate_set, plan_list_summary
from app.schemas.common import Meta, MutationDTO
from app.schemas.confirmation import AttendanceIn, GroupConfirmationIn, InputConfirmedDTO, InputConfirmIn
from app.schemas.input import InputIssue
from app.schemas.workspace import DuplicateDecision, WorkspaceChanges
from app.services.access import Mutation, run_mutation
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import issue_dto, load_input, save_changes
from app.services.manual import unconfirm_groups
from app.services.mutations import discipline_or_404, mutation_dto

_GAP_MESSAGES = {
    "NO_LESSONS": "у ній немає жодного заняття",
    "UNPLACED_LESSON": "є заняття без відомих часу, тижнів чи підтвердженого періоду",
    "UNRESOLVED_DUPLICATE": "можливий дубль групи з іншого файлу",
    "UNRESOLVED_RECORD": "є нерозв'язані записи розкладу, що можуть стосуватися групи",
}


def set_group_confirmation(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, group_id: str, body: GroupConfirmationIn
) -> tuple[MutationDTO, Meta]:
    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        group = loaded.effective.group(group_id)
        if group is None:
            # Невідома, чужа група або група дисципліни іншого семестру не розкриваються (api.md §2).
            raise not_found()
        confirmed_ids = loaded.changes.confirmed_group_ids
        if body.confirmed:
            # Прогалини групи обчислює domain/ (одне джерело з її статусом); тут лише відмова (api.md §6).
            gaps = loaded.effective.group_gaps.get(group.id, [])
            if gaps:
                reasons = "; ".join(_GAP_MESSAGES[reason] for reason in gaps)
                # Кожна прогалина — окремий елемент details[]: клієнт показує причини, а не виводить їх сам.
                raise ApiError(
                    409,
                    "GROUP_INCOMPLETE",
                    f"Групу не можна підтвердити: {reasons}.",
                    [detail("/confirmed", reason, _GAP_MESSAGES[reason]) for reason in gaps],
                )
            if group.id in confirmed_ids:
                return Mutation(value=None, changed=False, affected_ids=[])
            confirmed_ids.append(group.id)
        else:
            if group.id not in confirmed_ids:
                return Mutation(value=None, changed=False, affected_ids=[])
            confirmed_ids.remove(group.id)
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[group.id, group.discipline_id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


def resolve_duplicate(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, body: DuplicateDecision
) -> tuple[MutationDTO, Meta]:
    """Рішення щодо можливого дубля (api.md §6 PUT /input/duplicate-resolution; епік 4 §6.4).

    Записи мають існувати в ефективному вході сесії (інакше 404, чужі не розкриваються). Для груп — це імпортовані
    групи однієї дисципліни з однаковою назвою з різних файлів: збіг назви сам по собі записи не об'єднує
    (422 `INCONSISTENT_VALUE`). Запис — id групи або id запису, уже обʼєднаного в неї, тож рішення можна змінити.
    `MERGE_SAME` обʼєднує групи (`domain/duplicate_merge.py`: усі джерела й різні заняття лишаються, однакові заняття
    зводяться), `KEEP_DISTINCT` лишає їх окремими; підтвердження зачеплених груп скасовується. Нове рішення замінює
    попередні, що перетинаються з ним за записами; повтор — no-op.
    """

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        effective = loaded.effective
        ids = list(dict.fromkeys(body.record_ids))
        group_ids: set[str] = set()
        if body.record_type == "GROUP":
            # Запис — id групи або id запису, що вже обʼєднано в неї (щоб рішення можна було змінити).
            located = [effective.group_record(i) for i in ids]
            if any(item is None for item in located):
                raise not_found()
            found = [item for item in located if item is not None]
            group_ids = {group.id for group, _ in found}
            if not is_duplicate_candidate_set(found):
                raise validation_failed(
                    [
                        detail(
                            "/recordIds",
                            "INCONSISTENT_VALUE",
                            "Рішення можливе лише для груп однієї дисципліни з однаковою назвою з різних файлів.",
                        )
                    ]
                )
        else:
            lessons = [effective.lesson(i) for i in ids]
            if any(x is None for x in lessons):
                raise not_found()
            if len({x.discipline_id for x in lessons if x is not None}) > 1:
                raise validation_failed(
                    [detail("/recordIds", "INCONSISTENT_VALUE", "Заняття мають належати одній дисципліні.")]
                )
        decisions = loaded.changes.duplicate_decisions
        key = set(ids)
        existing = next((d for d in decisions if d.record_type == body.record_type and set(d.record_ids) == key), None)
        if existing is not None and existing.decision == body.decision:
            return Mutation(value=None, changed=False, affected_ids=[])
        # Нове рішення замінює попередні, що перетинаються з ним за записами: суперечливі рішення
        # (наприклад, `MERGE_SAME{A,B}` і `KEEP_DISTINCT{A,B,C}`) не зберігаються разом (data-model.md §7).
        replaced = [d for d in decisions if d.record_type == body.record_type and key & set(d.record_ids)]
        kept = [d for d in decisions if d not in replaced]
        # Записи замінених рішень теж змінили стан (можуть знову стати нерозв'язаним дублем).
        affected = list(dict.fromkeys([*ids, *(i for d in replaced for i in d.record_ids)]))
        loaded.changes.duplicate_decisions = [
            *kept,
            DuplicateDecision(record_type=body.record_type, record_ids=ids, decision=body.decision),
        ]
        if body.record_type == "GROUP":
            if body.decision == "KEEP_DISTINCT":
                # Розʼєднання: ручне заняття, додане до обʼєднаної групи, могло стосуватися будь-якої з колишніх груп.
                _spread_manual_lessons(loaded.changes, [group for group, _ in found if len(group.sources) > 1])
            # Обʼєднання чи розʼєднання змінює склад групи: підтвердження учасників скасовується (domain-model.md §3.4).
            unconfirm_groups(loaded, {*affected, *group_ids})
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=affected)

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


def _spread_manual_lessons(changes: WorkspaceChanges, merged_groups: list[Group]) -> None:
    """Після розʼєднання ручне заняття над обʼєднаною групою потрапляє в усі її колишні групи.

    Студент додавав його до однієї (обʼєднаної) групи й не вказував, до якої з двох: заняття лишається в обох, а
    зайве він видаляє сам. Підтвердження груп скасовує викликач. Явна правка складу занять розкладу (`groupIds` у
    `recordEdits`) не змінюється: це прямий вибір студента."""
    for group in merged_groups:
        members = [s.record_id for s in group.sources]
        for lesson in changes.manual_lessons:
            if group.id in lesson.group_ids:
                lesson.group_ids = list(dict.fromkeys([*lesson.group_ids, *members]))


def set_attendance(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: AttendanceIn
) -> tuple[MutationDTO, Meta]:
    """`NO_SCHEDULED_CLASSES` встановлюється лише явно; `REGULAR` повертає статус, обчислений за звичайними правилами.

    Групи й заняття не видаляються, `planListConfirmed` не скидається (епік 2 §6.2, §6.3).
    """

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = discipline_or_404(loaded, discipline_id)
        no_classes = loaded.changes.no_scheduled_classes_discipline_ids
        if body.value == "NO_SCHEDULED_CLASSES":
            if discipline.id in no_classes:
                return Mutation(value=None, changed=False, affected_ids=[])
            no_classes.append(discipline.id)
        else:
            if discipline.id not in no_classes:
                return Mutation(value=None, changed=False, affected_ids=[])
            no_classes.remove(discipline.id)
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[discipline.id])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return mutation_dto(result), response_meta


@dataclass
class _Confirmed:
    readiness: Literal["FULL", "PARTIAL"]
    summary: PlanListSummary
    issues: list[InputIssue]


def confirm_plan_list(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, body: InputConfirmIn
) -> tuple[InputConfirmedDTO, Meta]:
    """Підтвердження переліку дисциплін (api.md §6 POST /input/confirm; епік 2 §6.3).

    Відмови (422 VALIDATION_FAILED, INCONSISTENT_VALUE) ревізію не змінюють; порядок: непорожній
    `periodConfirmations` (у зрізі розкладів немає, обмеження знімає Епік 4) → порожній вхід (`readiness = EMPTY`) →
    відкритий `DISCIPLINE_PERIOD_UNCONFIRMED`. Групи автоматично не підтверджуються. Повтор — no-op, але переліки
    повертаються. Переліки, `readiness` і `issues` беруться з входу, перерахованого після зміни прапорця.
    """

    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        if body.period_confirmations:
            raise validation_failed(
                [
                    detail(
                        "/periodConfirmations",
                        "INCONSISTENT_VALUE",
                        "Підтвердження періодів файлів поки не підтримано.",
                    )
                ]
            )
        if loaded.effective.readiness == "EMPTY":
            raise validation_failed(
                [
                    detail(
                        "/confirmPlanList",
                        "INCONSISTENT_VALUE",
                        "У переліку немає жодної дисципліни обраного семестру.",
                    )
                ]
            )
        if any(i.code == "DISCIPLINE_PERIOD_UNCONFIRMED" for i in loaded.effective.issues):
            raise validation_failed(
                [
                    detail(
                        "/confirmPlanList",
                        "INCONSISTENT_VALUE",
                        "Спершу вкажіть семестр дисциплін із нерозпізнаним семестром.",
                    )
                ]
            )
        changed = not loaded.changes.plan_list_confirmed
        if changed:
            loaded.changes.plan_list_confirmed = True
            save_changes(loaded)
            # Перерахунок після зміни прапорця: readiness залежить від planListConfirmed.
            loaded = load_input(db, row)
        effective = loaded.effective
        # readiness = EMPTY відхилено вище, тож тут лише FULL або PARTIAL.
        readiness: Literal["FULL", "PARTIAL"] = "FULL" if effective.readiness == "FULL" else "PARTIAL"
        confirmed = _Confirmed(
            readiness=readiness,
            summary=plan_list_summary(effective),
            issues=[issue_dto(i) for i in effective.issues],
        )
        return Mutation(value=confirmed, changed=changed, affected_ids=[])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    confirmed = cast(_Confirmed, result.value)
    return (
        InputConfirmedDTO(
            mutation=mutation_dto(result),
            readiness=confirmed.readiness,
            included_discipline_ids=confirmed.summary.included_discipline_ids,
            unaccounted_discipline_ids=confirmed.summary.unaccounted_discipline_ids,
            unchecked_group_ids=confirmed.summary.unchecked_group_ids,
            issues=confirmed.issues,
        ),
        response_meta,
    )
