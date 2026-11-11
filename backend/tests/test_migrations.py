"""Міграції Alembic (епік §6, §9 «Міграції»). Лише на тестовій БД."""
from alembic import command
from alembic.script import ScriptDirectory
from conftest import alembic_config
from sqlalchemy import inspect, text


def _tables(engine) -> set[str]:
    return set(inspect(engine).get_table_names())


def _columns(engine, table: str) -> set[str]:
    return {c["name"] for c in inspect(engine).get_columns(table)}


def test_single_head():
    heads = ScriptDirectory.from_config(alembic_config()).get_heads()
    assert len(heads) == 1, heads


def test_head_schema(db_engine):
    assert {"sessions", "workspaces", "source_files"} <= _tables(db_engine)
    assert "analysis_results" not in _tables(db_engine)
    assert "academic_year_start" not in _columns(db_engine, "sessions")


def test_upgrade_from_empty_db_and_downgrade_to_0001(db_engine):
    cfg = alembic_config()
    try:
        command.downgrade(cfg, "base")
        assert "sessions" not in _tables(db_engine)
        command.upgrade(cfg, "head")
        assert {"sessions", "workspaces", "source_files"} <= _tables(db_engine)

        command.downgrade(cfg, "0001")
        assert "workspaces" not in _tables(db_engine)
        assert "source_files" not in _tables(db_engine)
        assert "academic_year_start" in _columns(db_engine, "sessions")
    finally:
        command.upgrade(cfg, "head")
    assert "academic_year_start" not in _columns(db_engine, "sessions")


def test_downgrade_with_existing_session_restores_not_null_column(db, client):
    r = client.post("/api/v1/sessions", json={"semester": "AUTUMN"})
    assert r.status_code == 201
    cfg = alembic_config()
    try:
        command.downgrade(cfg, "0001")
        column = next(c for c in inspect(db).get_columns("sessions") if c["name"] == "academic_year_start")
        assert column["nullable"] is False
        assert column["default"] is None  # тимчасовий server_default знято
        with db.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM sessions")).scalar() == 1
    finally:
        command.upgrade(cfg, "head")
