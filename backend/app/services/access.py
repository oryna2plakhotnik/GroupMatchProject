"""Доступ до сесії, строк дії та ревізія входу (api.md §1–§2, ADR-0005, епік §4).

Кожна операція — одна транзакція: перевірка сесії (і ревізії для мутацій), дія, продовження строку.
Помилка відкочує транзакцію, тому 4xx/5xx строк не продовжують.
"""

import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TypeVar

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.repositories.analysis import reset_if_exists
from app.repositories.sessions import get_session
from app.schemas.common import Meta
from app.services.errors import ApiError

SESSION_TTL = timedelta(days=7)
_IF_MATCH_RE = re.compile(r'^"input-(\d+)"$')

T = TypeVar("T")


@dataclass
class Mutation:
    """Результат дії мутації: чи змінився вхід і які сутності зачеплено."""

    value: object
    changed: bool
    affected_ids: list[str]
    # Виставляє run_mutation: чи було скинуто поточний результат аналізу (MutationDTO.resultReset).
    result_reset: bool = False


def now() -> datetime:
    return datetime.now(UTC)


def parse_session_id(raw: str | None) -> uuid.UUID:
    if raw is None or not raw.strip():
        raise ApiError(400, "SESSION_REQUIRED", "Сесію не передано.")
    try:
        value = uuid.UUID(raw.strip())
    except ValueError:
        raise ApiError(400, "INVALID_SESSION_ID", "Некоректний ідентифікатор сесії.") from None
    return value


def require_if_match(raw: str | None) -> int:
    if raw is None or not raw.strip():
        raise ApiError(428, "PRECONDITION_REQUIRED", "Потрібна поточна ревізія даних (If-Match).")
    match = _IF_MATCH_RE.match(raw.strip())
    if not match:
        raise ApiError(412, "INPUT_REVISION_MISMATCH", "Дані змінилися. Оновіть сторінку.")
    return int(match.group(1))


def load_active(db: Session, session_id: uuid.UUID, *, for_update: bool = False) -> SessionRow:
    row = get_session(db, session_id, for_update=for_update)
    if row is None:
        raise ApiError(404, "SESSION_NOT_FOUND", "Сесію не знайдено.")
    if row.expires_at <= now():
        raise ApiError(410, "SESSION_EXPIRED", "Строк роботи із сесією завершився.")
    return row


def touch(row: SessionRow) -> None:
    moment = now()
    row.last_activity_at = moment
    row.expires_at = moment + SESSION_TTL


def meta(row: SessionRow) -> Meta:
    return Meta(input_revision=row.input_revision, expires_at=row.expires_at)


def run_read(db: Session, raw_session_id: str | None, action: Callable[[SessionRow], T]) -> tuple[T, Meta]:
    session_id = parse_session_id(raw_session_id)
    with db.begin():
        # FOR UPDATE: ревізія й дані читаються узгоджено, паралельна мутація не вклинюється між ними (без знімка).
        row = load_active(db, session_id, for_update=True)
        value = action(row)
        touch(row)
    return value, meta(row)


def run_mutation(
    db: Session,
    raw_session_id: str | None,
    raw_if_match: str | None,
    action: Callable[[SessionRow], Mutation],
) -> tuple[Mutation, Meta]:
    """Перевірка ревізії, дія і збільшення input_revision — одна транзакція з блокуванням сесії."""
    session_id = parse_session_id(raw_session_id)
    expected = require_if_match(raw_if_match)
    with db.begin():
        row = load_active(db, session_id, for_update=True)
        if row.input_revision != expected:
            raise ApiError(412, "INPUT_REVISION_MISMATCH", "Дані змінилися. Оновіть сторінку.")
        result = action(row)
        if result.changed:
            row.input_revision += 1
            # Єдине місце скидання результату: через run_mutation проходять усі мутації входу (Епік 3 §6.6).
            result.result_reset = reset_if_exists(db, row.id, row.input_revision)
        touch(row)
    return result, meta(row)
