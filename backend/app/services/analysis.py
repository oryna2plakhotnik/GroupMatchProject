"""Запуск і поточний запис аналізу (api.md §7; ADR-0005, ADR-0006, ADR-0010; Епік 3 §6.6).

`POST /analysis` — три фази. «Початок» і «Завершення» — короткі транзакції з блокуванням `sessions` і рядка
`analysis_results`; обчислення виконується між ними поза транзакцією, без утримання блокувань. Право записати
результат визначають `run_id`, `input_revision` і lease (ADR-0010), а не фізична зупинка обчислення.
Правил категоризації тут немає: вони в `domain/analysis`.
"""

import logging
import time
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import AnalysisResultRow, SessionRow
from app.domain.analysis import analyze
from app.domain.analysis.model import (
    AnalysisResult,
    AnalysisSnapshot,
    DisciplineSnapshot,
    GroupSnapshot,
    LessonSnapshot,
)
from app.domain.effective import EffectiveInput
from app.repositories import analysis as repo
from app.repositories.sessions import get_session
from app.schemas.analysis import (
    AnalysisCatalog,
    AnalysisDetails,
    AnalysisDTO,
    AnalysisStartIn,
    StoredAnalysisPayload,
)
from app.schemas.common import Meta
from app.schemas.errors import ErrorObject
from app.schemas.session import AnalysisState
from app.services.access import load_active, meta, now, parse_session_id, require_if_match, run_read, touch
from app.services.errors import ApiError
from app.services.input import LoadedInput, input_dto, load_input

logger = logging.getLogger(__name__)

# Константи сервісу: тести можуть їх підміняти; нових змінних середовища немає (Епік 3 §6.6).
RUN_BUDGET_SECONDS = 15
LEASE_SECONDS = 20

_REVISION_MISMATCH = ("INPUT_REVISION_MISMATCH", "Дані змінилися. Оновіть сторінку.")


class _MonotonicDeadline:
    """Бюджет обчислення на монотонному годиннику (ADR-0006). Ядро лише викликає `expired()`."""

    def __init__(self, budget_seconds: float) -> None:
        self._end = time.monotonic() + budget_seconds

    def expired(self) -> bool:
        return time.monotonic() >= self._end


# --- знімок і каталог -------------------------------------------------------------------------------


def build_snapshot(effective: EffectiveInput) -> AnalysisSnapshot:
    """Незмінний знімок ефективного набору (domain/effective.py) для ядра."""
    return AnalysisSnapshot(
        disciplines=tuple(
            DisciplineSnapshot(id=d.id, status=d.status, data_complete=d.data_complete)  # type: ignore[arg-type]
            for d in effective.disciplines
        ),
        groups=tuple(
            GroupSnapshot(
                id=g.id,
                discipline_id=g.discipline_id,
                status=g.status,  # type: ignore[arg-type]
                lesson_ids=tuple(g.lesson_ids),
            )
            for g in effective.groups
        ),
        lessons=tuple(
            LessonSnapshot(
                id=x.id,
                discipline_id=x.discipline_id,
                type=x.type,  # type: ignore[arg-type]
                group_ids=tuple(x.group_ids),
                day=x.day,
                start_time=x.start_time,
                end_time=x.end_time,
                weeks=tuple(x.weeks) if x.weeks is not None else None,
                placement=x.placement_status,  # type: ignore[arg-type]
            )
            for x in effective.lessons
        ),
    )


def _has_basis(effective: EffectiveInput) -> bool:
    """Хоча б одна підтверджена дисципліна з COMPLETE-групою та заняттями (api.md §7, «Передумови»)."""
    complete = {g.discipline_id for g in effective.groups if g.status == "COMPLETE" and g.lesson_ids}
    return any(d.status == "CONFIRMED" and d.id in complete for d in effective.disciplines)


def _details(result: AnalysisResult, row: SessionRow, loaded: LoadedInput) -> AnalysisDetails:
    """Деталі результату: висновки ядра + каталог усіх дисциплін, груп і занять (не звужується до області підбору)."""
    snapshot = input_dto(row, loaded)
    return AnalysisDetails(
        schema_version=2,
        period=snapshot.period,
        scope=result.scope,
        discipline_analysis=result.discipline_analysis,
        group_categories=result.group_categories,
        linked_packages=result.linked_packages,
        catalog=AnalysisCatalog(
            disciplines=snapshot.disciplines,
            groups=snapshot.groups,
            lessons=snapshot.lessons,
            unresolved_records=snapshot.unresolved_records,
            issues=snapshot.issues,
        ),
        calendar_overlaps=result.calendar_overlaps,
        overlap_overview_complete=result.overlap_overview_complete,
        forced_conflicts=result.forced_conflicts,
        registration_guide=result.registration_guide,
        warnings=result.warnings,
    )


# --- запис ↔ DTO ------------------------------------------------------------------------------------


def _error_json(code: str, message: str) -> dict[str, Any]:
    return ErrorObject(code=code, message=message).model_dump(mode="json")


def _to_dto(row: AnalysisResultRow) -> AnalysisDTO:
    details = None
    if row.payload is not None:
        details = StoredAnalysisPayload.model_validate(row.payload).details
    return AnalysisDTO(
        id=str(row.id),
        input_revision=row.input_revision,
        execution_status=row.execution_status,  # type: ignore[arg-type]
        coverage=row.coverage,  # type: ignore[arg-type]
        outcome=row.outcome,  # type: ignore[arg-type]
        classification_complete=row.classification_complete,
        calculated_at=row.calculated_at,
        error=ErrorObject.model_validate(row.error) if row.error is not None else None,
        details=details,
    )


@dataclass
class _Finished:
    """Результат обчислення, перевірений до запису (invariants AnalysisDTO)."""

    status: str
    result: AnalysisResult
    payload: dict[str, Any] | None


def _finish_values(result: AnalysisResult, row: SessionRow, loaded: LoadedInput, revision: int) -> _Finished:
    """Складає й перевіряє підсумок до «Завершення»: невалідний результат — технічна помилка, а не COMPLETED."""
    if result.timed_out:
        # Рішення зрізу (Епік 3 §6.5): за TIMED_OUT `details = null`, payload не зберігається.
        finished = _Finished("TIMED_OUT", result, None)
        calculated_at = None
        details = None
    else:
        details = _details(result, row, loaded)
        payload = StoredAnalysisPayload(
            schema_version=2, reference_selection=result.reference_selection, details=details
        )
        finished = _Finished("COMPLETED", result, payload.model_dump(mode="json", by_alias=True))
        calculated_at = now()
    AnalysisDTO(  # перевірка інваріантів станів до запису
        id=str(uuid.uuid4()),
        input_revision=revision,
        execution_status=finished.status,  # type: ignore[arg-type]
        coverage=result.coverage,
        outcome=result.outcome,
        classification_complete=result.classification_complete,
        calculated_at=calculated_at,
        error=None,
        details=details,
    )
    return finished


# --- GET /analysis, GET /session --------------------------------------------------------------------


def _close_if_lease_expired(db: Session, row: SessionRow) -> AnalysisResultRow | None:
    """Сплив lease без термінального стану → атомарно FAILED/ANALYSIS_INTERRUPTED (ADR-0010)."""
    current = repo.get_result(db, row.id, for_update=True)
    if current is not None and current.execution_status == "RUNNING":
        moment = repo.db_now(db)
        if current.run_lease_until is not None and current.run_lease_until <= moment:
            error = _error_json("ANALYSIS_INTERRUPTED", "Запуск аналізу перервано без завершення.")
            repo.fail_running(db, row.id, error, run_id=current.run_id, expired_before=moment)
            current = repo.get_result(db, row.id, for_update=True)
    return current


def get_analysis(db: Session, raw_session_id: str | None) -> tuple[AnalysisDTO | None, Meta]:
    def action(row: SessionRow) -> AnalysisDTO | None:
        current = _close_if_lease_expired(db, row)
        return _to_dto(current) if current is not None else None

    return run_read(db, raw_session_id, action)


def analysis_state(db: Session, row: SessionRow) -> AnalysisState:
    """`analysisState` для GET /session: NOT_STARTED — рядка немає."""
    current = _close_if_lease_expired(db, row)
    return "NOT_STARTED" if current is None else current.execution_status  # type: ignore[return-value]


# --- POST /analysis ---------------------------------------------------------------------------------


@dataclass
class _Started:
    run_id: uuid.UUID
    snapshot: AnalysisSnapshot
    row: SessionRow
    loaded: LoadedInput


def _begin(db: Session, session_id: uuid.UUID, expected: int, scope: str) -> _Started:
    """«Початок»: сесія, If-Match, активний запуск, передумови — до очищення результату; далі RUNNING."""
    started: _Started | None = None
    failure: ApiError | None = None
    with db.begin():
        row = load_active(db, session_id, for_update=True)
        if row.input_revision != expected:
            raise ApiError(412, *_REVISION_MISMATCH)
        moment = repo.db_now(db)
        current = repo.get_result(db, session_id, for_update=True)
        if current is not None and current.execution_status == "RUNNING":
            if current.run_lease_until is not None and current.run_lease_until > moment:
                raise ApiError(409, "ANALYSIS_IN_PROGRESS", "Аналіз уже виконується.")
            # lease сплив: старий запуск закривається, новий отримує новий run_id
            repo.fail_running(
                db,
                session_id,
                _error_json("ANALYSIS_INTERRUPTED", "Запуск аналізу перервано без завершення."),
                run_id=current.run_id,
            )
            current = repo.get_result(db, session_id, for_update=True)

        loaded = load_input(db, row)
        effective = loaded.effective
        # Відмова передумов піднімається після виходу з транзакції: закриття простроченого lease вище не відкочується,
        # а транзакція без `touch` строк сесії не продовжує (api.md §2).
        failure = _precondition_failure(loaded, scope)
        if failure is None:
            run_id = uuid.uuid4()
            repo.start_run(
                db,
                session_id,
                current,
                input_revision=row.input_revision,
                run_id=run_id,
                lease_until=moment + timedelta(seconds=LEASE_SECONDS),
            )
            started = _Started(run_id=run_id, snapshot=build_snapshot(effective), row=row, loaded=loaded)
    if failure is not None:
        raise failure
    assert started is not None
    return started


def _precondition_failure(loaded: LoadedInput, scope: str) -> ApiError | None:
    """Перша порушена передумова: перелік → основа → повнота для FULL (api.md §7)."""
    effective = loaded.effective
    if not loaded.changes.plan_list_confirmed:
        return ApiError(409, "PLAN_LIST_NOT_CONFIRMED", "Перелік дисциплін не підтверджено.")
    if not _has_basis(effective):
        return ApiError(409, "INPUT_NOT_READY", "Немає жодної підтвердженої дисципліни з повною групою та заняттями.")
    if scope == "FULL" and effective.readiness != "FULL":
        return ApiError(409, "INPUT_INCOMPLETE", "Для повного аналізу потрібні повні дані всіх дисциплін.")
    return None


def _fail_after_error(db: Session, session_id: uuid.UUID, run_id: uuid.UUID, expected: int) -> bool:
    """Технічна помилка після «Початку»: FAILED/INTERNAL_ERROR (лише якщо рядок усе ще цього запуску).

    Повертає, чи змінився вхід за час обчислення: зміна входу має пріоритет (api.md §7), тож тоді запис уже
    NOT_CALCULATED, а відповідь — 409 INPUT_CHANGED_DURING_ANALYSIS, а не 500.
    """
    with db.begin():
        row = get_session(db, session_id, for_update=True)
        input_changed = row is not None and row.input_revision != expected
        repo.fail_running(db, session_id, _error_json("INTERNAL_ERROR", "Внутрішня помилка аналізу."), run_id=run_id)
    return input_changed


def start_analysis(
    db: Session, raw_session_id: str | None, raw_if_match: str | None, body: AnalysisStartIn
) -> tuple[AnalysisDTO, Meta]:
    session_id = parse_session_id(raw_session_id)
    expected = require_if_match(raw_if_match)

    started = _begin(db, session_id, expected, body.scope)

    # Обчислення: поза транзакцією, синхронно. Зупинка — лише перевірки deadline всередині ядра (ADR-0006).
    try:
        result = analyze(started.snapshot, body.scope, _MonotonicDeadline(RUN_BUDGET_SECONDS))
        finished = _finish_values(result, started.row, started.loaded, expected)
    except Exception as exc:  # noqa: BLE001 — у журнал лише тип винятку: без даних занять і секретів.
        logger.error("Аналіз завершився технічною помилкою (%s)", type(exc).__name__)
        if _fail_after_error(db, session_id, started.run_id, expected):
            raise ApiError(409, "INPUT_CHANGED_DURING_ANALYSIS", "Дані змінилися під час аналізу.") from None
        raise ApiError(500, "INTERNAL_ERROR", "Внутрішня помилка аналізу.") from None

    interrupted = False
    with db.begin():
        row = load_active(db, session_id, for_update=True)
        if row.input_revision != expected:
            # Зміна входу має пріоритет: запис уже NOT_CALCULATED (run_mutation), старий запуск нічого не пише.
            raise ApiError(409, "INPUT_CHANGED_DURING_ANALYSIS", "Дані змінилися під час аналізу.")
        current = repo.get_result(db, session_id, for_update=True)
        if current is None:
            raise ApiError(409, "INPUT_CHANGED_DURING_ANALYSIS", "Дані змінилися під час аналізу.")
        if current.run_id != started.run_id:
            raise ApiError(409, "ANALYSIS_IN_PROGRESS", "Аналіз уже виконується.")
        if current.execution_status == "RUNNING":
            moment = repo.db_now(db)
            if current.run_lease_until is None or current.run_lease_until <= moment:
                # Власний lease сплив до «Завершення»: результат не записується (ADR-0010).
                interrupted = repo.fail_running(
                    db,
                    session_id,
                    _error_json("ANALYSIS_INTERRUPTED", "Запуск аналізу перервано без завершення."),
                    run_id=started.run_id,
                )
            else:
                current.execution_status = finished.status
                current.coverage = finished.result.coverage
                current.outcome = finished.result.outcome
                current.classification_complete = finished.result.classification_complete
                current.payload = finished.payload
                current.error = None
                current.calculated_at = now() if finished.status == "COMPLETED" else None
                current.run_lease_until = None
                touch(row)
        else:
            interrupted = True  # рядок уже закрило інше звернення (GET /analysis, GET /session)
        dto = None if interrupted else _to_dto(current)

    if dto is None:
        raise ApiError(500, "ANALYSIS_INTERRUPTED", "Запуск аналізу перервано без завершення.")
    return dto, meta(row)
