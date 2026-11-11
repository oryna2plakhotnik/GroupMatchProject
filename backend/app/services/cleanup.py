"""Очищення прострочених сесій (ADR-0005, data-model.md §11).

Доступ до сесії припиняється точно за `expires_at` (services/access.py); тут прострочені сесії
фізично видаляються разом із workspaces і source_files. У журнал потрапляє лише кількість:
ідентифікатори сесій (секрети доступу) не логуються.
"""

import logging
from datetime import datetime

from sqlalchemy.orm import Session

from app.repositories.sessions import delete_expired_sessions
from app.services.access import now

# Логер Uvicorn: сервер сам налаштовує його вивід (INFO видно), тож глобальний логер застосунку не змінюється.
logger = logging.getLogger("uvicorn.error")


def purge_expired_sessions(db: Session, moment: datetime | None = None) -> int:
    """Видаляє прострочені на `moment` (за замовчуванням — зараз) сесії в одній транзакції; повертає їх кількість."""
    with db.begin():
        deleted = delete_expired_sessions(db, moment or now())
    if deleted:
        logger.info("Очищення прострочених сесій: видалено %d", deleted)
    return deleted
