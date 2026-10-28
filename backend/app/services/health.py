import logging

from sqlalchemy.engine import Engine

from app.repositories.health import ping_database
from app.schemas.health import HealthDTO

logger = logging.getLogger(__name__)


class DatabaseUnavailable(Exception):
    pass


def check_health(engine: Engine) -> HealthDTO:
    try:
        ping_database(engine)
    except Exception as exc:
        # У журнал — лише тип помилки: рядок підключення та credentials не логуються.
        logger.warning("Health-check: БД недоступна (%s)", type(exc).__name__)
        raise DatabaseUnavailable from exc
    return HealthDTO(status="ok", database="ok")
