from sqlalchemy import text
from sqlalchemy.engine import Engine


def ping_database(engine: Engine) -> None:
    """Легка перевірка з'єднання. Кидає виняток, якщо БД недоступна."""
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
