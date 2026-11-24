"""Підтвердження даних до аналізу: група, відсутність планових занять, перелік дисциплін (епік 2 §6.1–§6.3; api.md §6).

Стани зберігаються у WorkspaceChanges. Усі мутації — лише через `run_mutation` (ревізія, блокування, строк дії);
помилка відкочує транзакцію, тому відмова ревізію не змінює. Повтор того самого значення — no-op (`changed = false`).
"""

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.schemas.common import Meta, MutationDTO
from app.schemas.confirmation import AttendanceIn, GroupConfirmationIn
from app.services.access import Mutation, run_mutation
from app.services.errors import ApiError, not_found
from app.services.input import load_input, save_changes
from app.services.mutations import discipline_or_404, mutation_dto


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
            if not group.lesson_ids:
                raise ApiError(409, "GROUP_INCOMPLETE", "Групу не можна підтвердити: у ній немає жодного заняття.")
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
