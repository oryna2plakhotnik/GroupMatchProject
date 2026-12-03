"""Підтвердження зіставлення курсів розкладу з дисциплінами ІНП (US-06; api.md §6; епік 4 §6.4).

Зіставлення зберігається у WorkspaceChanges. Кандидат лише пропонує відповідник і нічого не підтверджує (НП-8):
студент підтверджує сам. Валідація — тут, а не у frontend чи БД.
"""

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.domain.effective import build_effective_input, groups_with_changed_composition
from app.domain.schedule_courses import read_schedule_courses
from app.schemas.common import Meta, MutationDTO
from app.schemas.errors import ErrorDetail
from app.schemas.manual import MappingIn
from app.schemas.workspace import Mapping
from app.services.access import Mutation, run_mutation
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import load_input, save_changes
from app.services.manual import unconfirm_groups


def _reference_details(course_ids: list[str], known: set[str]) -> list[ErrorDetail]:
    details = []
    if not course_ids:
        details.append(detail("/courseRecordIds", "REQUIRED", "Вкажіть принаймні один курс розкладу."))
    elif len(set(course_ids)) != len(course_ids):
        details.append(detail("/courseRecordIds", "DUPLICATE", "Курси не повинні повторюватися."))
    for index, course_id in enumerate(course_ids):
        if course_id not in known:
            details.append(
                detail(f"/courseRecordIds/{index}", "INVALID_REFERENCE", "Курсу немає серед чинних розкладів сесії.")
            )
    return details


def confirm_mapping(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, discipline_id: str, body: MappingIn
) -> tuple[MutationDTO, Meta]:
    def action(row: SessionRow) -> Mutation:
        loaded = load_input(db, row)
        discipline = loaded.effective.discipline(discipline_id)
        if discipline is None:
            # Чужа, невідома дисципліна або запис іншого семестру не розкриваються (api.md §2).
            raise not_found()

        course_ids = [str(c) for c in body.course_record_ids]
        known = {course.id for course in read_schedule_courses(loaded.sources)}
        details = _reference_details(course_ids, known)
        if details:
            raise validation_failed(details, "Перевірте курси зіставлення.")

        mappings = loaded.changes.mappings
        taken_by_others = {c for m in mappings if m.discipline_id != discipline.id for c in m.course_record_ids}
        if taken_by_others & set(course_ids):
            raise ApiError(409, "MAPPING_CONFLICT", "Курс уже зіставлено з іншою дисципліною.")

        own = next((m for m in mappings if m.discipline_id == discipline.id), None)
        if own is not None and set(own.course_record_ids) == set(course_ids):
            return Mutation(value=None, changed=False, affected_ids=[discipline.id])

        confirmed = Mapping(discipline_id=discipline.id, course_record_ids=course_ids)
        loaded.changes.mappings = [m for m in mappings if m.discipline_id != discipline.id] + [confirmed]
        # Зміна зіставлення додає чи прибирає файли (курси) груп, зокрема обʼєднаної: групи зі зміненим складом занять
        # треба підтвердити заново (domain-model.md §3.4), решта підтверджень лишається.
        after = build_effective_input(row.semester, row.week_count, loaded.sources, loaded.changes)
        changed_groups = groups_with_changed_composition(loaded.effective, after)
        unconfirm_groups(loaded, changed_groups)
        save_changes(loaded)
        return Mutation(value=None, changed=True, affected_ids=[discipline.id, *sorted(changed_groups)])

    result, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return (
        MutationDTO(changed=result.changed, affected_entity_ids=result.affected_ids, result_reset=result.result_reset),
        response_meta,
    )
