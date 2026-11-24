"""Сесія і конфіденційність: граничні випадки з критеріїв приймання US-02 (requirements.md, «US-02», НП-7; api.md §2).

Доповнює `test_api_sessions.py` (його не змінює): кордон строку, відмови для всіх змінюючих операцій,
нерозрізненість чужого й неіснуючого ресурсу, відсутність секрету в журналах, `Cache-Control: no-store`,
строга перевірка числових полів.
"""
import logging
import uuid

import pytest
from conftest import API, fixture_bytes
from sqlalchemy import text

SAMPLE = fixture_bytes("inp_sample_2025_2026.pdf")


def _set_expiry(db, session_id: str, *, seconds_from_now: float) -> None:
    """Задає `expires_at` відносно «зараз»; `last_activity_at` раніше, бо БД вимагає `expires_at` пізніше за нього."""
    with db.begin() as conn:
        conn.execute(
            text(
                "UPDATE sessions SET last_activity_at = now() - make_interval(secs => 3600), "
                "expires_at = now() + make_interval(secs => :s) WHERE id = :id"
            ),
            {"s": seconds_from_now, "id": session_id},
        )


def _error_shape(response):
    body = response.json()["error"]
    return response.status_code, body["code"], body["message"], body["details"]


# --- Строка дії: кордон ---------------------------------------------------------------------------


def test_session_just_before_expiry_is_still_available(new_session, db):
    s = new_session()
    _set_expiry(db, s.id, seconds_from_now=60)
    assert s.get("/session").status_code == 200


def test_session_just_after_expiry_is_gone(new_session, db):
    """Строк минув на секунду: доступ припиняється одразу, без очікування очищення (НП-7, ADR-0005)."""
    s = new_session()
    _set_expiry(db, s.id, seconds_from_now=-1)
    r = s.get("/session")
    assert r.status_code == 410, r.text
    assert r.json()["error"]["code"] == "SESSION_EXPIRED"


def test_expired_session_rejects_file_upload_and_replacement(new_session, db):
    """Прострочена сесія недоступна для будь-якої операції, а не лише для читання й груп."""
    s = new_session()
    s.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))])
    file_id = s.input()["files"][0]["id"]
    _set_expiry(db, s.id, seconds_from_now=-1)

    uploaded = s.upload([("INP", "inp.pdf", SAMPLE)])
    assert uploaded.status_code == 410, uploaded.text
    replaced = s.replace(file_id, "inp.pdf", SAMPLE, expected_generation=1)
    assert replaced.status_code == 410, replaced.text
    with db.connect() as conn:
        statuses = conn.execute(
            text("SELECT status FROM source_files WHERE session_id = :id"), {"id": s.id}
        ).scalars().all()
    assert statuses == ["FAILED"], "прострочена сесія не повинна змінюватися"


# --- Чужий і неіснуючий ресурс не розрізняються ---------------------------------------------------


def test_foreign_file_is_indistinguishable_from_unknown(new_session):
    """«Відповідь не розкриває, чи існують такі дані» (US-02, сценарій «Інша сесія…»)."""
    a = new_session()
    a.upload([("INP", "x.pdf", fixture_bytes("not_an_inp.pdf"))])
    foreign_id = a.input()["files"][0]["id"]
    b = new_session()
    foreign = b.replace(foreign_id, "inp.pdf", SAMPLE, expected_generation=1)
    unknown = b.replace(str(uuid.uuid4()), "inp.pdf", SAMPLE, expected_generation=1)
    assert _error_shape(foreign) == _error_shape(unknown)


def test_unknown_session_id_is_404(client):
    """Невідомий секрет сесії дає 404 `SESSION_NOT_FOUND` без жодних даних (api.md §2, «Доступ»).

    Чужий секрет без відома власника технічно неможливо відрізнити від невідомого: сервер перевіряє лише його
    наявність, тому окремого порівняння «чужий проти неіснуючого» для сесії немає.
    """
    r = client.get(f"{API}/input", headers={"X-Session-ID": str(uuid.uuid4())})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "SESSION_NOT_FOUND"


# --- Заголовки й журнали --------------------------------------------------------------------------


def test_responses_are_not_cacheable(session_with_inp):
    """Дані студента не кешуються проміжними вузлами: `Cache-Control: no-store` на успіху й на помилці (api.md §1)."""
    s = session_with_inp()
    ok = s.get("/input")
    missing = s.client.get(f"{API}/input", headers={"X-Session-ID": str(uuid.uuid4())})
    created = s.client.post(f"{API}/sessions", json={"semester": "AUTUMN"})
    for response in (ok, missing, created):
        assert "no-store" in response.headers.get("Cache-Control", ""), response.status_code


def test_session_secret_never_appears_in_logs(new_session, caplog):
    """Секрет сесії не потрапляє до журналів застосунку на жодному кроці сценарію (US-02, НП-7).

    Обмеження: `caplog` бачить лише журнали Python-логерів у процесі тесту. Access-log сервера uvicorn тут не
    запускається, тож його вміст (зокрема URL запитів) цим тестом не перевіряється; секрет передається в заголовку,
    а не в URL (api.md §1).
    """
    with caplog.at_level(logging.DEBUG):
        s = new_session()
        s.upload([("INP", "inp.pdf", SAMPLE)])
        s.get("/input")
        d = s.input()["disciplines"][0]
        s.post(f"/disciplines/{d['id']}/groups", json={"name": "1"})
        s.post(f"/disciplines/{d['id']}/groups", json={"name": ""})  # 422
        s.post(f"/disciplines/{uuid.uuid4()}/groups", json={"name": "1"})  # 404
    assert s.id not in caplog.text


# --- Строга перевірка числових полів (api.md §2: `weekCount` — ціле число) --------------------------------------


@pytest.mark.parametrize("week_count", [True, "10", 10.0, 10.5], ids=["bool", "рядок", "ціле-як-дробове", "дробове"])
def test_week_count_must_be_an_integer(client, week_count):
    """`weekCount` — ціле число: `true`, `"10"` і `10.0` не перетворюються мовчки на кількість тижнів."""
    r = client.post(f"{API}/sessions", json={"semester": "AUTUMN", "weekCount": week_count})
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert any(d["path"] == "/weekCount" for d in r.json()["error"]["details"])
