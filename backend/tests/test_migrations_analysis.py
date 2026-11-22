"""Міграція 0004: таблиця analysis_results (Епік 3 §8, §11.3 «Міграції»; data-model.md §5). Лише на тестовій БД.

CHECK за шляхом усередині JSONB (зокрема `details.overlapOverviewComplete`) не перевіряється:
цю умову гарантує сервіс (data-model.md §5, §10; Епік 3 §14.5).
"""
import json
import uuid

import pytest
from alembic import command
from conftest import alembic_config
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

PAYLOAD = json.dumps({"schemaVersion": 2})
ERROR = json.dumps({"code": "INTERNAL_ERROR", "message": "Не вдалося виконати операцію.", "details": []})


def _insert(conn, session_id: str, **columns) -> None:
    values = {"id": str(uuid.uuid4()), "session_id": session_id, "input_revision": 0, **columns}
    names = ", ".join(values)
    params = ", ".join(
        f"CAST(:{k} AS jsonb)" if k in ("payload", "error") and values[k] is not None else f":{k}" for k in values
    )
    conn.execute(text(f"INSERT INTO analysis_results ({names}) VALUES ({params})"), values)


@pytest.fixture
def session_id(new_session) -> str:
    return new_session().id


def _accepts(db, session_id: str, **columns) -> None:
    with db.begin() as conn:
        _insert(conn, session_id, **columns)


def _rejects(db, session_id: str, **columns) -> None:
    with pytest.raises(IntegrityError), db.begin() as conn:
        _insert(conn, session_id, **columns)


def test_columns(db_engine):
    columns = {c["name"]: c for c in inspect(db_engine).get_columns("analysis_results")}
    assert set(columns) == {
        "id",
        "session_id",
        "input_revision",
        "execution_status",
        "coverage",
        "outcome",
        "classification_complete",
        "run_id",
        "run_lease_until",
        "payload",
        "error",
        "calculated_at",
        "updated_at",
    }
    nullable = {name for name, c in columns.items() if c["nullable"]}
    assert nullable == {"coverage", "run_id", "run_lease_until", "payload", "error", "calculated_at"}


def test_defaults_give_not_calculated(db, session_id):
    _accepts(db, session_id)
    with db.connect() as conn:
        row = conn.execute(
            text(
                "SELECT execution_status, outcome, classification_complete, coverage, payload, error, calculated_at "
                "FROM analysis_results WHERE session_id = :id"
            ),
            {"id": session_id},
        ).one()
    assert tuple(row) == ("NOT_CALCULATED", "UNDETERMINED", False, None, None, None, None)


def test_one_result_per_session(db, session_id):
    _accepts(db, session_id)
    _rejects(db, session_id)


def test_result_is_deleted_with_session(db, session_id):
    _accepts(db, session_id)
    with db.begin() as conn:
        conn.execute(text("DELETE FROM sessions WHERE id = :id"), {"id": session_id})
    with db.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM analysis_results")).scalar() == 0


def test_result_requires_existing_session(db):
    _rejects(db, str(uuid.uuid4()))


@pytest.mark.parametrize(
    "columns",
    [
        {"input_revision": -1},
        {"execution_status": "STALE"},
        {"coverage": "SOME"},
        {"outcome": "BEST_COMPROMISE"},
    ],
)
def test_rejects_values_outside_contract(db, session_id, columns):
    _rejects(db, session_id, **columns)


def test_running_requires_run_id_and_lease(db, session_id):
    _rejects(db, session_id, execution_status="RUNNING")
    _rejects(db, session_id, execution_status="RUNNING", run_id=str(uuid.uuid4()))
    _rejects(db, session_id, execution_status="RUNNING", run_lease_until="2026-11-23T10:00:00Z")
    _accepts(
        db, session_id, execution_status="RUNNING", run_id=str(uuid.uuid4()), run_lease_until="2026-11-23T10:00:00Z"
    )


@pytest.mark.parametrize("columns", [{"payload": PAYLOAD}, {"calculated_at": "2026-11-23T10:00:00Z"}])
def test_running_has_no_payload_or_calculated_at(db, session_id, columns):
    _rejects(
        db,
        session_id,
        execution_status="RUNNING",
        run_id=str(uuid.uuid4()),
        run_lease_until="2026-11-23T10:00:00Z",
        **columns,
    )


def test_completed_requirements(db, session_id):
    complete = {
        "execution_status": "COMPLETED",
        "coverage": "FULL",
        "outcome": "COMPATIBLE_SELECTION_FOUND",
        "classification_complete": True,
        "payload": PAYLOAD,
        "calculated_at": "2026-11-23T10:00:00Z",
    }
    _rejects(db, session_id, **{**complete, "classification_complete": False})
    _rejects(db, session_id, **{**complete, "payload": None})
    _rejects(db, session_id, **{**complete, "calculated_at": None})
    _accepts(db, session_id, **complete)


def test_timed_out_requires_unfinished_classification(db, session_id):
    _rejects(db, session_id, execution_status="TIMED_OUT", classification_complete=True)
    _accepts(db, session_id, execution_status="TIMED_OUT", classification_complete=False)


def test_timed_out_may_keep_partial_payload(db, session_id):
    _accepts(db, session_id, execution_status="TIMED_OUT", classification_complete=False, payload=PAYLOAD)


@pytest.mark.parametrize(
    "columns",
    [
        {"outcome": "COMPATIBLE_SELECTION_FOUND"},
        {"classification_complete": True},
        {"coverage": "FULL"},
        {"payload": PAYLOAD},
        {"error": ERROR},
        {"calculated_at": "2026-11-23T10:00:00Z"},
        {"run_id": str(uuid.uuid4())},
        {"run_lease_until": "2026-11-23T10:00:00Z"},
    ],
)
def test_not_calculated_has_no_computed_fields(db, session_id, columns):
    _rejects(db, session_id, execution_status="NOT_CALCULATED", **columns)


def test_failed_requires_error_and_no_payload(db, session_id):
    _rejects(db, session_id, execution_status="FAILED")
    _rejects(db, session_id, execution_status="FAILED", error=ERROR, payload=PAYLOAD)
    _accepts(db, session_id, execution_status="FAILED", error=ERROR)


def test_downgrade_to_0003_and_back(db_engine):
    cfg = alembic_config()
    try:
        command.downgrade(cfg, "0003")
        assert "analysis_results" not in inspect(db_engine).get_table_names()
        assert {"sessions", "workspaces", "source_files"} <= set(inspect(db_engine).get_table_names())
    finally:
        command.upgrade(cfg, "head")
    assert "analysis_results" in inspect(db_engine).get_table_names()
