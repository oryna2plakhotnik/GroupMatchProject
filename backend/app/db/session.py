from sqlalchemy import create_engine
from sqlalchemy.engine import Engine

from app.config import settings


def make_engine(url: str | None = None, connect_timeout: int | None = None) -> Engine:
    return create_engine(
        url or settings.database_url,
        pool_pre_ping=True,
        connect_args={"connect_timeout": connect_timeout or settings.db_health_timeout_seconds},
    )


engine = make_engine()
