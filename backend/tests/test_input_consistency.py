"""GET /input і мутації (виправлення К.Б3).

Перший тест — смоук-перевірка збігу ревізії, ETag і даних у послідовних запитах; гонку він не перевіряє.
Другий перевіряє сам механізм: читання чекає на блокування рядка сесії, яке тримає мутація.
"""
import threading

from conftest import fixture_bytes
from sqlalchemy import text


def test_get_input_revision_etag_and_data_are_consistent(new_session):
    s = new_session()
    r = s.get("/input")
    assert r.status_code == 200
    assert r.json()["meta"]["inputRevision"] == 0
    assert r.headers["ETag"] == '"input-0"'
    assert r.json()["data"]["disciplines"] == []

    assert s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))]).status_code == 200
    r = s.get("/input")
    revision = r.json()["meta"]["inputRevision"]
    assert revision == 1
    assert r.headers["ETag"] == f'"input-{revision}"'
    assert len(r.json()["data"]["disciplines"]) == 7
    assert r.json()["data"]["files"][0]["status"] == "PROCESSED"


def test_get_input_waits_for_in_flight_mutation(new_session, db):
    """Мутація тримає рядок сесії (FOR UPDATE): читання не повертає старі ревізію й дані, а чекає її завершення."""
    s = new_session()
    result: dict = {}
    reader = threading.Thread(target=lambda: result.update(response=s.get("/input")))

    with db.connect() as conn, conn.begin():
        conn.execute(text("SELECT 1 FROM sessions WHERE id = CAST(:id AS uuid) FOR UPDATE"), {"id": s.id})
        reader.start()
        reader.join(timeout=1.0)
        assert reader.is_alive(), "GET /input не чекав на блокування мутації: можливе читання без узгодження"
        conn.execute(
            text("UPDATE sessions SET input_revision = input_revision + 1 WHERE id = CAST(:id AS uuid)"),
            {"id": s.id},
        )

    reader.join(timeout=10)
    assert not reader.is_alive()
    response = result["response"]
    assert response.status_code == 200
    assert response.json()["meta"]["inputRevision"] == 1
    assert response.headers["ETag"] == '"input-1"'
