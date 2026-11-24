"""Імпорт ІНП: граничні випадки з критеріїв приймання US-05.1 (docs/requirements.md, «US-05.1»; api.md §5).

Доповнює `test_api_files.py` (його не змінює): там перевіряється лише наявність повідомлення про помилку,
а критерій вимагає зрозумілу причину без технічних подробиць, різну для різних причин.
"""
import json
import uuid

import pytest
from conftest import API, fixture_bytes

SAMPLE = fixture_bytes("inp_sample_2025_2026.pdf")

# Причини з критерію приймання US-05.1 (таблиця «Examples»), для кожної — характерна частина тексту.
REASONS = [
    ("not_an_inp.pdf", "FILE_PARSE_FAILED", "Структуру таблиці не розпізнано"),
    ("inp_no_text_layer.pdf", "PDF_TEXT_LAYER_MISSING", "немає текстового шару"),
    ("corrupted.pdf", "FILE_PARSE_FAILED", "не вдається відкрити"),
    (None, "UNSUPPORTED_FILE_FORMAT", "Формат не підтримується"),  # None — вміст, що не є PDF
]
TECHNICAL_WORDS = ("traceback", "exception", "pdfplumber", "pdfminer", "stack", ".py", "errno", "none", "null")


def _upload_failed(s, name: str | None):
    content = fixture_bytes(name) if name else "це не PDF".encode()
    r = s.upload([("INP", name or "plan.pdf", content)])
    assert r.status_code == 200, r.text
    file = r.json()["data"]["items"][0]["file"]
    assert file["status"] == "FAILED", file
    return file


@pytest.mark.parametrize(("name", "code", "phrase"), REASONS, ids=[r[1] + ":" + str(r[0]) for r in REASONS])
def test_failed_file_has_clear_reason(new_session, name, code, phrase):
    """Студент бачить причину зі списку критерію, а не загальну фразу «помилка»."""
    file = _upload_failed(new_session(), name)
    assert file["error"]["code"] == code
    assert phrase in file["error"]["message"], file["error"]["message"]


@pytest.mark.parametrize(("name", "code", "phrase"), REASONS, ids=[r[1] + ":" + str(r[0]) for r in REASONS])
def test_failed_file_message_has_no_technical_details(new_session, name, code, phrase):
    message = _upload_failed(new_session(), name)["error"]["message"].lower()
    assert not [w for w in TECHNICAL_WORDS if w in message], message


def test_different_failure_reasons_have_different_messages(new_session):
    """Дві різні причини не зливаються в одне повідомлення."""
    messages = {_upload_failed(new_session(), name)["error"]["message"] for name, *_ in REASONS}
    assert len(messages) == len(REASONS), messages


def test_failed_file_shows_filename_and_actions_data(new_session):
    """Студент бачить файл, який не опрацьовано (назва) і може замінити його (покоління для заміни)."""
    file = _upload_failed(new_session(), "not_an_inp.pdf")
    assert file["filename"]
    assert file["generation"] == 1


# --- Вхідні дані, що не є коректним файлом --------------------------------------------------------


def test_empty_file_is_a_failed_file_not_a_server_error(new_session):
    s = new_session()
    r = s.upload([("INP", "empty.pdf", b"")])
    assert r.status_code == 200, r.text
    file = r.json()["data"]["items"][0]["file"]
    assert file["status"] == "FAILED"
    assert file["error"]["code"] == "UNSUPPORTED_FILE_FORMAT"


def test_file_above_single_file_limit_is_failed_with_payload_too_large(new_session):
    """api.md §5: файл понад 10 МБ — помилка окремого файлу (HTTP 200), решта пакета не страждає."""
    s = new_session()
    big = b"%PDF-1.4\n" + b"0" * (10 * 1024 * 1024 + 1)
    r = s.upload([("INP", "big.pdf", big)])
    assert r.status_code == 200, r.text
    file = r.json()["data"]["items"][0]["file"]
    assert (file["status"], file["error"]["code"]) == ("FAILED", "PAYLOAD_TOO_LARGE")
    assert s.input()["disciplines"] == []


@pytest.mark.parametrize("filename", ["../../etc/passwd.pdf", "C:\\Users\\x\\ІНП.pdf", "ф" * 300 + ".pdf", "\n.pdf"])
def test_unusual_filenames_do_not_break_import(new_session, filename):
    """Назва файлу не потрапляє до системи як шлях і не ламає обробку; зберігається нейтральна назва."""
    s = new_session()
    r = s.upload([("INP", filename, SAMPLE)])
    assert r.status_code == 200, r.text
    file = r.json()["data"]["items"][0]["file"]
    assert file["status"] == "PROCESSED"
    assert file["filename"] == "ІНП.pdf"


# --- Некоректний запит із файлами -----------------------------------------------------------------


def test_manifest_item_without_binary_part_is_rejected(new_session):
    """api.md §5: відсутня бінарна частина — 400 `INVALID_MULTIPART`; запит лишається multipart (поле без файлу)."""
    s = new_session()
    manifest = [{"clientFileId": str(uuid.uuid4()), "sourceType": "INP"}]
    r = s.client.post(f"{API}/files", files={"manifest": (None, json.dumps(manifest))}, headers=s.headers(0))
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "INVALID_MULTIPART"
    assert s.input()["files"] == []


def test_binary_part_not_in_manifest_is_rejected(new_session):
    s = new_session()
    r = s.client.post(
        f"{API}/files",
        data={"manifest": json.dumps([])},
        files=[("file_unknown", ("a.pdf", SAMPLE, "application/pdf"))],
        headers=s.headers(0),
    )
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "INVALID_MULTIPART"
    assert s.input()["files"] == []


def test_unknown_source_type_is_rejected(new_session):
    """api.md §5: `sourceType` — `INP` або `SCHEDULE`; інше значення — некоректний manifest, 400 `INVALID_MULTIPART`."""
    s = new_session()
    client_file_id = str(uuid.uuid4())
    manifest = [{"clientFileId": client_file_id, "sourceType": "PASSPORT"}]
    r = s.client.post(
        f"{API}/files",
        data={"manifest": json.dumps(manifest)},
        files=[(f"file_{client_file_id}", ("a.pdf", SAMPLE, "application/pdf"))],
        headers=s.headers(0),
    )
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "INVALID_MULTIPART"
    assert s.input()["files"] == []


def test_inp_upload_does_not_change_input_when_manifest_is_invalid(new_session):
    """Некоректний запит не залишає часткового стану: ревізія й файли не змінюються."""
    s = new_session()
    r = s.client.post(
        f"{API}/files",
        data={"manifest": "[]"},
        files=[("file_x", ("a.pdf", SAMPLE, "application/pdf"))],
        headers=s.headers(0),
    )
    assert r.status_code == 400
    assert s.get("/session").json()["meta"]["inputRevision"] == 0
    assert s.input()["files"] == []
