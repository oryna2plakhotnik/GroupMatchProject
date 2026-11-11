from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings


def make_engine(url: str | None = None, connect_timeout: int | None = None) -> Engine:
    return create_engine(
        url or settings.database_url,
        pool_pre_ping=True,
        connect_args={"connect_timeout": connect_timeout or settings.db_health_timeout_seconds},
    )


engine = make_engine()
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """Сесія SQLAlchemy на запит. Транзакціями керують сервіси."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
