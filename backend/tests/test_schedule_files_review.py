"""Правки за ШІ-рев'ю PR #138 (Епік 4, 4.1, B2b; api.md §5).

Окремий файл від `test_schedule_file_parsing.py` і `test_api_files_schedule.py`, які не змінюються. Тести без БД
виконуються завжди; двосесійний тест `get_file` потребує `TEST_DATABASE_URL`.
"""

import logging
import uuid

import pytest
from conftest import fixture_bytes
from sqlalchemy import text
from test_api_files_schedule import SCHEDULE, failed_schedule
from test_parser_schedule_xlsx import build_xlsx, row
from test_schedule_file_parsing import OPEN_MESSAGE, parse, payload_with

from app.services import files

# ---------------------------------------------------------------------------------------------------------------
# Важливо 1: читання файлу не повертає застарілий об'єкт з identity map
# ---------------------------------------------------------------------------------------------------------------


def test_get_file_refreshes_an_object_already_in_the_identity_map():
    """Той самий клас помилки, що й для `SessionRow`: з `expire_on_commit=False` повторний SELECT не оновлює об'єкт."""
    from app.repositories import files as repository

    captured = {}

    class FakeResult:
        def scalar_one_or_none(self):
            return None

    class FakeSession:
        def execute(self, stmt):
            captured["options"] = stmt.get_execution_options()
            return FakeResult()

    repository.get_file(FakeSession(), uuid.uuid4(), uuid.uuid4())  # type: ignore[arg-type]
    assert captured["options"].get("populate_existing") is True


def test_get_file_sees_changes_made_by_another_session(new_session, db_engine):
    """Файл, змінений іншою сесією БД, читається актуальним, навіть якщо виклик тримає старий об'єкт."""
    from sqlalchemy.orm import sessionmaker

    from app.repositories.files import get_file

    s = new_session("SPRING")
    failed = failed_schedule(s)
    file_id = uuid.UUID(failed["id"])
    maker = sessionmaker(bind=db_engine, expire_on_commit=False)
    holder, other = maker(), maker()
    try:
        with holder.begin():
            held = get_file(holder, uuid.UUID(s.id), file_id)
            assert held is not None and held.generation == 1
        with other.begin():
            other.execute(text("UPDATE source_files SET generation = 5 WHERE id = :id"), {"id": str(file_id)})
        with holder.begin():
            fresh = get_file(holder, uuid.UUID(s.id), file_id)
            assert fresh is held
            assert fresh.generation == 5
    finally:
        holder.close()
        other.close()


# ---------------------------------------------------------------------------------------------------------------
# Дрібниця 3: збій парсера не мовчить, але й не логує вміст
# ---------------------------------------------------------------------------------------------------------------


def test_unexpected_parser_failure_is_logged_with_the_exception_type_only(monkeypatch, caplog):
    def boom(content):
        raise RuntimeError("СЕКРЕТНИЙ-ВМІСТ-КЛІТИНКИ")

    monkeypatch.setattr(files, "parse_schedule_xlsx", boom)
    with caplog.at_level(logging.DEBUG):
        parsed = parse(SCHEDULE)
    assert parsed.status == "FAILED" and parsed.error is not None and parsed.error["message"] == OPEN_MESSAGE
    assert "RuntimeError" in caplog.text
    assert "СЕКРЕТНИЙ-ВМІСТ-КЛІТИНКИ" not in caplog.text


def test_document_text_is_not_logged_while_parsing(caplog):
    """Сильніша за перевірку на «ВИКЛАДАЧ»: маркер гарантовано є в клітинках файлу."""
    marker = "МАРКЕР-УНІКАЛЬНОГО-ВМІСТУ"
    content = build_xlsx([row(course=f"Курс {marker}, Тестенко А.Б.", room=marker)])
    with caplog.at_level(logging.DEBUG):
        parsed = parse(content)
    assert parsed.payload is not None and marker in str(parsed.payload)  # маркер справді розібрано
    assert marker not in caplog.text


# ---------------------------------------------------------------------------------------------------------------
# Прогалини тестів: межі сумарного ліміту
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("active", "new", "exceeds"),
    [
        ([payload_with(4999, 0)], payload_with(1, 0), False),
        ([payload_with(4999, 0)], payload_with(2, 0), True),
        ([payload_with(0, 19_999)], payload_with(0, 1), False),
        ([payload_with(0, 19_999)], payload_with(0, 2), True),
        ([payload_with(2500, 10_000), payload_with(2000, 9_999)], payload_with(500, 1), False),
        ([payload_with(2500, 10_000), payload_with(2000, 9_999)], payload_with(501, 1), True),
    ],
)
def test_total_record_limits_at_the_exact_boundary(active, new, exceeds):
    assert files.exceeds_record_limits(active, new) is exceeds


def test_oversized_fixture_still_exceeds_the_limit_after_the_new_sheet_limits():
    parsed = parse(fixture_bytes("schedule_oversized.xlsx"))
    assert parsed.error is not None and parsed.error["code"] == "IMPORT_LIMIT_EXCEEDED"
