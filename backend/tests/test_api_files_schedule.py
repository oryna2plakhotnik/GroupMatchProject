"""Імпорт розкладів: POST /files зі SCHEDULE і PUT /files/{id} для FAILED-розкладу (Епік 4, 4.1, B2b; api.md §5).

Тести зафіксовано до реалізації. Потребують тестової БД (`TEST_DATABASE_URL`). Еталонний розклад — весняний, тож сесії
створюються зі `SPRING`. Чисті функції сервісу перевіряє `test_schedule_file_parsing.py`.
"""
import logging

import pytest
from conftest import API, fixture_bytes
from sqlalchemy import text
from test_parser_schedule_xlsx import build_xlsx, row
from test_schedule_file_parsing import (
    DOCX_MESSAGE,
    LIMIT_MESSAGE,
    NEGATIVE_CASES,
    PERIOD_MESSAGE,
)

SCHEDULE = fixture_bytes("schedule_sample.xlsx")
INP = fixture_bytes("inp_sample_2025_2026.pdf")
NOT_A_TEMPLATE = fixture_bytes("schedule_not_a_template.xlsx")


def other_schedule(n: int = 0) -> bytes:
    """Інший коректний весняний розклад (інший вміст, тож інший хеш)."""
    return build_xlsx([row(room=f"1-{n}")])


def many_groups_schedule(prefix: str, count: int) -> bytes:
    labels = ",".join(f"{prefix}{n}" for n in range(count))
    return build_xlsx([row(course=f"Курс {prefix}, Тестенко А.Б.", group=labels)])


def schedule_rows(db, session_id: str) -> list[dict]:
    with db.connect() as conn:
        result = conn.execute(
            text("SELECT * FROM source_files WHERE session_id = :id AND source_type = 'SCHEDULE' ORDER BY slot_number"),
            {"id": session_id},
        )
        return [dict(r._mapping) for r in result]


def items(response) -> list[dict]:
    assert response.status_code == 200, response.text
    return response.json()["data"]["items"]


def revision(s) -> int:
    return s.get("/session").json()["meta"]["inputRevision"]


# ---------------------------------------------------------------------------------------------------------------
# Успішне завантаження
# ---------------------------------------------------------------------------------------------------------------


def test_upload_sample_schedule(new_session, db):
    s = new_session("SPRING")
    r = s.upload([("SCHEDULE", "Іваненко_розклад.xlsx", SCHEDULE)])
    body = r.json()
    item = items(r)[0]
    assert item["outcome"] == "CREATED"
    file = item["file"]
    assert (file["sourceType"], file["format"], file["status"]) == ("SCHEDULE", "XLSX", "PROCESSED")
    assert file["filename"] == "Розклад 1.xlsx"
    assert (file["generation"], file["periodConfirmed"], file["warnings"], file["error"]) == (1, True, [], None)
    assert body["data"]["inputChanged"] is True
    assert body["meta"]["inputRevision"] == 1

    [stored] = schedule_rows(db, s.id)
    assert (stored["slot_number"], stored["status"], stored["filename"]) == (1, "PROCESSED", "Розклад 1.xlsx")
    assert stored["error"] is None and stored["warnings"] == []
    payload = stored["payload"]
    assert (len(payload["courses"]), len(payload["groups"]), len(payload["lessons"])) == (7, 11, 21)


def test_inp_and_two_schedules_in_one_request(new_session, db):
    s = new_session("SPRING")
    r = s.upload([("INP", "inp.pdf", INP), ("SCHEDULE", "a.xlsx", SCHEDULE), ("SCHEDULE", "b.xlsx", other_schedule())])
    result = items(r)
    assert [i["outcome"] for i in result] == ["CREATED"] * 3
    assert [i["file"]["sourceType"] for i in result] == ["INP", "SCHEDULE", "SCHEDULE"]
    assert [i["file"]["filename"] for i in result] == ["ІНП.pdf", "Розклад 1.xlsx", "Розклад 2.xlsx"]
    assert r.json()["meta"]["inputRevision"] == 1, "ревізія зростає один раз на весь пакет"
    assert [row_["slot_number"] for row_ in schedule_rows(db, s.id)] == [1, 2]


def test_next_request_takes_the_next_free_slot(new_session, db):
    s = new_session("SPRING")
    items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))
    second = items(s.upload([("SCHEDULE", "b.xlsx", other_schedule())]))[0]["file"]
    assert second["filename"] == "Розклад 2.xlsx"
    assert [r["slot_number"] for r in schedule_rows(db, s.id)] == [1, 2]
    assert revision(s) == 2


def test_schedule_without_mapping_adds_no_records_and_marks_candidates(new_session):
    """Розклад без підтвердженого зіставлення (Епік 4, 4.2, §6.4; замінює тест 4.1 за рішенням Т1 від 24.11).

    Записи курсу потрапляють в ефективний набір лише через підтверджений `Mapping` (`data-model.md` §8), тож груп,
    занять і зіставлень не додається. Дисципліна з кандидатом стає `NEEDS_MATCHING_CONFIRMATION`: без issue
    `MAPPING_UNCONFIRMED` і без `MISSING_SCHEDULE`, дані неповні (`domain-model.md` §3.3, §3.5). Решта входу ІНП не
    змінюється. `unresolvedRecords` порожній лише тому, що в еталоні немає записів із `courseId = null`: такі записи
    входять і без зіставлення (§14 п. 2).
    """
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    before = s.input()
    items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))
    after = s.input()
    assert [f["sourceType"] for f in after["files"]] == ["INP", "SCHEDULE"]
    assert after["files"][1]["periodConfirmed"] is True
    for key in ("groups", "lessons", "mappings", "unresolvedRecords"):
        assert after[key] == before[key], key

    names = {d["id"]: d["name"] for d in after["disciplines"]}
    candidates = {c["disciplineId"] for c in after["mappingCandidates"]}
    assert {names[d] for d in candidates} == {
        "Математична статистика",
        "Методи оптимізації та дослідження операцій",
        "Рівняння математичної фізики",
        "Статистичні основи веб-аналітики",
        "Якісна теорія диференціальних рівнянь",
    }

    assert [d["id"] for d in after["disciplines"]] == [d["id"] for d in before["disciplines"]]
    for old, new in zip(before["disciplines"], after["disciplines"], strict=True):
        if new["id"] in candidates:
            assert old["status"] == "NOT_FOUND_IN_SCHEDULE"
            assert new == {**old, "status": "NEEDS_MATCHING_CONFIRMATION", "dataComplete": False}
        else:
            assert new == old, new["name"]

    expected_issues = [
        i for i in before["issues"] if not (i["code"] == "MISSING_SCHEDULE" and i["disciplineId"] in candidates)
    ]
    assert len(expected_issues) == len(before["issues"]) - len(candidates)
    assert after["issues"] == expected_issues
    assert not [i for i in after["issues"] if i["code"] == "MAPPING_UNCONFIRMED"]
    assert after["readiness"] == "PARTIAL"


# ---------------------------------------------------------------------------------------------------------------
# Дублі
# ---------------------------------------------------------------------------------------------------------------


def test_same_file_again_is_already_present(new_session, db):
    s = new_session("SPRING")
    first = items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))[0]["file"]
    r = s.upload([("SCHEDULE", "copy.xlsx", SCHEDULE)])
    item = items(r)[0]
    assert item["outcome"] == "ALREADY_PRESENT"
    assert item["existingFileId"] == first["id"]
    assert item["warning"]["code"] == "DUPLICATE_FILE" and item["warning"]["message"]
    assert r.json()["data"]["inputChanged"] is False
    assert r.json()["meta"]["inputRevision"] == 1
    assert len(schedule_rows(db, s.id)) == 1


def test_same_file_twice_in_one_request(new_session, db):
    s = new_session("SPRING")
    r = s.upload([("SCHEDULE", "a.xlsx", SCHEDULE), ("SCHEDULE", "b.xlsx", SCHEDULE)])
    first, second = items(r)
    assert first["outcome"] == "CREATED"
    assert second["outcome"] == "ALREADY_PRESENT" and second["existingFileId"] == first["file"]["id"]
    assert r.json()["meta"]["inputRevision"] == 1
    assert len(schedule_rows(db, s.id)) == 1


# ---------------------------------------------------------------------------------------------------------------
# Помилки окремого файлу
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(("fixture", "code", "file_format", "message"), NEGATIVE_CASES)
def test_failed_schedule_does_not_change_input(new_session, db, fixture, code, file_format, message):
    s = new_session("SPRING")
    r = s.upload([("SCHEDULE", "x.xlsx", fixture_bytes(fixture))])
    file = items(r)[0]["file"]
    assert file["status"] == "FAILED" and file["format"] == file_format
    assert file["error"]["code"] == code and file["error"]["message"] == message
    assert file["warnings"] == [] and file["periodConfirmed"] is False
    assert r.json()["data"]["inputChanged"] is False
    assert r.json()["meta"]["inputRevision"] == 0
    [stored] = schedule_rows(db, s.id)
    assert stored["status"] == "FAILED" and stored["payload"] is None and stored["error"]["code"] == code


def test_failed_schedule_occupies_a_slot(new_session, db):
    s = new_session("SPRING")
    items(s.upload([("SCHEDULE", "x.xlsx", NOT_A_TEMPLATE)]))
    second = items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))[0]["file"]
    assert second["filename"] == "Розклад 2.xlsx"
    assert [r["slot_number"] for r in schedule_rows(db, s.id)] == [1, 2]


def test_failed_file_does_not_affect_other_files_of_the_request(new_session, db):
    s = new_session("SPRING")
    r = s.upload(
        [
            ("SCHEDULE", "a.xlsx", SCHEDULE),
            ("SCHEDULE", "b.xlsx", fixture_bytes("schedule_corrupted.xlsx")),
            ("SCHEDULE", "c.xlsx", other_schedule()),
        ]
    )
    result = items(r)
    assert [i["file"]["status"] for i in result] == ["PROCESSED", "FAILED", "PROCESSED"]
    assert r.json()["data"]["inputChanged"] is True
    assert r.json()["meta"]["inputRevision"] == 1
    assert [row_["slot_number"] for row_ in schedule_rows(db, s.id)] == [1, 2, 3]


def test_docx_is_rejected_until_it_is_supported(new_session):
    s = new_session("SPRING")
    file = items(s.upload([("SCHEDULE", "a.docx", fixture_bytes("schedule_sample.docx"))]))[0]["file"]
    assert (file["status"], file["format"], file["filename"]) == ("FAILED", "DOCX", "Розклад 1.docx")
    assert file["error"]["code"] == "UNSUPPORTED_FILE_FORMAT" and file["error"]["message"] == DOCX_MESSAGE


# ---------------------------------------------------------------------------------------------------------------
# Семестр
# ---------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("fixture", ["schedule_autumn.xlsx", "schedule_summer.xlsx"])
def test_other_semester_is_a_period_mismatch(new_session, fixture):
    s = new_session("SPRING")
    r = s.upload([("SCHEDULE", "x.xlsx", fixture_bytes(fixture))])
    file = items(r)[0]["file"]
    assert file["status"] == "FAILED" and file["periodConfirmed"] is False
    assert file["error"] == {"code": "FILE_PERIOD_MISMATCH", "message": PERIOD_MESSAGE, "details": []}
    assert r.json()["data"]["inputChanged"] is False


def test_matching_semester_is_confirmed(new_session):
    s = new_session("AUTUMN")
    file = items(s.upload([("SCHEDULE", "x.xlsx", fixture_bytes("schedule_autumn.xlsx"))]))[0]["file"]
    assert (file["status"], file["periodConfirmed"]) == ("PROCESSED", True)


def test_unknown_semester_needs_confirmation(new_session, db):
    s = new_session("SPRING")
    r = s.upload([("SCHEDULE", "x.xlsx", build_xlsx([row()], semester_line=None))])
    file = items(r)[0]["file"]
    assert (file["status"], file["periodConfirmed"]) == ("PROCESSED_WITH_WARNINGS", False)
    assert [w["code"] for w in file["warnings"]] == ["PERIOD_UNCONFIRMED"]
    assert r.json()["data"]["inputChanged"] is True
    assert schedule_rows(db, s.id)[0]["payload"]["periodEvidence"]["semester"] is None


# ---------------------------------------------------------------------------------------------------------------
# Попередження
# ---------------------------------------------------------------------------------------------------------------


def test_unsupported_lesson_model_is_a_warning_referring_to_the_record(new_session, db):
    s = new_session("SPRING")
    file = items(s.upload([("SCHEDULE", "lab.xlsx", fixture_bytes("schedule_lab.xlsx"))]))[0]["file"]
    assert file["status"] == "PROCESSED_WITH_WARNINGS"
    [warning] = file["warnings"]
    assert warning["code"] == "UNSUPPORTED_LESSON_MODEL"
    [stored] = schedule_rows(db, s.id)
    assert warning["recordIds"] == [r["id"] for r in stored["payload"]["unresolvedRecords"]]
    assert warning["location"] == stored["payload"]["unresolvedRecords"][0]["sourceLocation"]


# ---------------------------------------------------------------------------------------------------------------
# Слоти й ліміти
# ---------------------------------------------------------------------------------------------------------------


def fill_slots(s, count: int) -> list[bytes]:
    """Зберігає `count` різних коректних розкладів пакетами по 10 (ліміт файлів в одному запиті).

    Повертає збережені вмісти: файл, зібраний удруге, має інший хеш (openpyxl вбудовує час створення), тож
    «повтор» у тестах потрібно брати з цього переліку, а не збирати заново.
    """
    contents = [other_schedule(n) for n in range(count)]
    for start in range(0, count, 10):
        batch = contents[start : start + 10]
        items(s.upload([("SCHEDULE", f"{start + n}.xlsx", content) for n, content in enumerate(batch)]))
    return contents


def test_twenty_first_schedule_is_rejected(new_session, db):
    s = new_session("SPRING")
    fill_slots(s, 20)
    before = revision(s)
    r = s.upload([("SCHEDULE", "x.xlsx", other_schedule(100))])
    assert r.status_code == 409 and r.json()["error"]["code"] == "FILE_LIMIT_EXCEEDED"
    assert len(schedule_rows(db, s.id)) == 20
    assert revision(s) == before


def test_request_needing_more_slots_than_free_is_rejected_as_a_whole(new_session, db):
    s = new_session("SPRING")
    fill_slots(s, 19)
    r = s.upload([("SCHEDULE", "a.xlsx", other_schedule(100)), ("SCHEDULE", "b.xlsx", other_schedule(101))])
    assert r.status_code == 409 and r.json()["error"]["code"] == "FILE_LIMIT_EXCEEDED"
    assert len(schedule_rows(db, s.id)) == 19


def test_duplicate_does_not_need_a_slot(new_session, db):
    s = new_session("SPRING")
    saved = fill_slots(s, 19)
    r = s.upload([("SCHEDULE", "dup.xlsx", saved[0]), ("SCHEDULE", "new.xlsx", other_schedule(100))])
    assert [i["outcome"] for i in items(r)] == ["ALREADY_PRESENT", "CREATED"]
    assert len(schedule_rows(db, s.id)) == 20


def test_second_inp_is_still_rejected_and_nothing_else_is_saved(new_session, db):
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    r = s.upload([("INP", "other.pdf", fixture_bytes("not_an_inp.pdf")), ("SCHEDULE", "a.xlsx", SCHEDULE)])
    assert r.status_code == 409 and r.json()["error"]["code"] == "FILE_SLOT_EXISTS"
    assert schedule_rows(db, s.id) == []


@pytest.mark.parametrize("one_request", [True, False], ids=["one-request", "two-requests"])
def test_total_group_records_are_limited_and_the_excess_file_fails(new_session, db, one_request):
    """`overview.md` §8: 5000 записів груп у всіх джерелах; файл, що їх перевищує, стає FAILED (епік §6.3)."""
    s = new_session("SPRING")
    first, second = many_groups_schedule("А", 3000), many_groups_schedule("Б", 3000)
    if one_request:
        result = items(s.upload([("SCHEDULE", "a.xlsx", first), ("SCHEDULE", "b.xlsx", second)]))
    else:
        result = items(s.upload([("SCHEDULE", "a.xlsx", first)])) + items(s.upload([("SCHEDULE", "b.xlsx", second)]))
    assert [i["file"]["status"] for i in result] == ["PROCESSED", "FAILED"]
    assert result[1]["file"]["error"] == {"code": "IMPORT_LIMIT_EXCEEDED", "message": LIMIT_MESSAGE, "details": []}
    assert [r["status"] for r in schedule_rows(db, s.id)] == ["PROCESSED", "FAILED"]


# ---------------------------------------------------------------------------------------------------------------
# Атомарність, ревізія, приватність
# ---------------------------------------------------------------------------------------------------------------


def test_package_is_saved_atomically(new_session, db, monkeypatch):
    from app.services import files

    original = files.add_file
    calls: list[int] = []

    def failing(session, file_row):
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("збій запису другого файлу")
        original(session, file_row)

    monkeypatch.setattr(files, "add_file", failing)
    s = new_session("SPRING")
    with pytest.raises(RuntimeError):
        s.upload([("SCHEDULE", "a.xlsx", SCHEDULE), ("SCHEDULE", "b.xlsx", other_schedule())])
    assert schedule_rows(db, s.id) == []
    assert revision(s) == 0


def test_stale_revision_saves_nothing(new_session, db):
    s = new_session("SPRING")
    r = s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)], revision=7)
    assert r.status_code == 412 and r.json()["error"]["code"] == "INPUT_REVISION_MISMATCH"
    assert schedule_rows(db, s.id) == []


def test_original_name_and_content_are_not_stored_or_logged(new_session, db, caplog):
    s = new_session("SPRING")
    with caplog.at_level(logging.DEBUG):
        items(s.upload([("SCHEDULE", "Іваненко_Іван_розклад.xlsx", SCHEDULE)]))
    columns = set(schedule_rows(db, s.id)[0])
    assert not columns & {"content", "original", "data", "blob", "file"}
    with db.connect() as conn:
        dumped = conn.execute(
            text("SELECT payload::text || filename || warnings::text FROM source_files WHERE session_id = :id"),
            {"id": s.id},
        ).scalar_one()
    assert "Іваненко" not in dumped
    assert "Іваненко" not in caplog.text and "ВИКЛАДАЧ" not in caplog.text


# ---------------------------------------------------------------------------------------------------------------
# Заміна FAILED-розкладу
# ---------------------------------------------------------------------------------------------------------------


def failed_schedule(s) -> dict:
    return items(s.upload([("SCHEDULE", "x.xlsx", NOT_A_TEMPLATE)]))[0]["file"]


def test_replace_failed_schedule(new_session, db):
    s = new_session("SPRING")
    failed = failed_schedule(s)
    r = s.replace(failed["id"], "fixed.xlsx", SCHEDULE, expected_generation=1)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["file"]["id"] == failed["id"]
    assert (data["file"]["status"], data["file"]["generation"], data["file"]["error"]) == ("PROCESSED", 2, None)
    assert data["file"]["filename"] == "Розклад 1.xlsx" and data["file"]["periodConfirmed"] is True
    assert data["mutation"]["changed"] is True
    assert r.json()["meta"]["inputRevision"] == 1
    [stored] = schedule_rows(db, s.id)
    assert stored["status"] == "PROCESSED" and len(stored["payload"]["lessons"]) == 21 and stored["error"] is None


@pytest.mark.parametrize(
    ("fixture", "status", "code"),
    [
        ("schedule_corrupted.xlsx", 422, "FILE_PARSE_FAILED"),
        ("schedule_not_a_template.xlsx", 422, "FILE_PARSE_FAILED"),
        ("schedule_oversized.xlsx", 422, "IMPORT_LIMIT_EXCEEDED"),
        ("schedule_autumn.xlsx", 422, "FILE_PERIOD_MISMATCH"),
        ("schedule_legacy.doc", 415, "UNSUPPORTED_FILE_FORMAT"),
        ("schedule_sample.docx", 415, "UNSUPPORTED_FILE_FORMAT"),
    ],
)
def test_replace_with_bad_candidate_keeps_state(new_session, db, fixture, status, code):
    s = new_session("SPRING")
    failed = failed_schedule(s)
    r = s.replace(failed["id"], "c.xlsx", fixture_bytes(fixture), expected_generation=1)
    assert r.status_code == status and r.json()["error"]["code"] == code
    [stored] = schedule_rows(db, s.id)
    assert (stored["generation"], stored["status"]) == (1, "FAILED")
    assert revision(s) == 0


def test_replace_schedule_with_wrong_generation(new_session):
    s = new_session("SPRING")
    failed = failed_schedule(s)
    r = s.replace(failed["id"], "x.xlsx", SCHEDULE, expected_generation=5)
    assert r.status_code == 409 and r.json()["error"]["code"] == "FILE_GENERATION_CONFLICT"


def test_replace_processed_schedule_is_not_supported_yet(new_session):
    """Заміна опрацьованого файлу з правилами залежних правок — Епік 8."""
    s = new_session("SPRING")
    file = items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))[0]["file"]
    r = s.replace(file["id"], "b.xlsx", other_schedule(), expected_generation=1)
    assert r.status_code == 422
    error = r.json()["error"]
    assert error["code"] == "VALIDATION_FAILED" and any(d["code"] == "INCONSISTENT_VALUE" for d in error["details"])
    assert s.input()["files"][0]["status"] == "PROCESSED"


def test_replace_does_not_reach_files_of_another_session(new_session):
    owner, other = new_session("SPRING"), new_session("SPRING")
    failed = failed_schedule(owner)
    r = other.client.put(
        f"{API}/files/{failed['id']}",
        data={"expectedGeneration": "1", "acceptDependentChangesLoss": "false"},
        files=[("file", ("a.xlsx", SCHEDULE, "application/octet-stream"))],
        headers=other.headers(other.revision),
    )
    assert r.status_code == 404 and r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"
    assert owner.input()["files"][0]["status"] == "FAILED"


# ---------------------------------------------------------------------------------------------------------------
# Правки за ШІ-рев'ю B2b
# ---------------------------------------------------------------------------------------------------------------


def test_locked_session_read_is_fresh_even_when_the_row_is_still_held(new_session, db_engine):
    """Блокувальне читання сесії завжди бачить актуальну ревізію, навіть якщо виклик тримає старий об'єкт.

    Без цього `run_mutation` порівнює If-Match із застарілим значенням і дозволяє перезапис новішої редакції
    (`AGENTS.md` §6; `api.md` §5 «Атомарність»).
    """
    import uuid

    from sqlalchemy.orm import sessionmaker

    from app.repositories.sessions import get_session

    s = new_session("SPRING")
    maker = sessionmaker(bind=db_engine, expire_on_commit=False)
    holder, other = maker(), maker()
    try:
        with holder.begin():
            held = get_session(holder, uuid.UUID(s.id), for_update=True)
            assert held is not None and held.input_revision == 0
        with other.begin():
            other.execute(text("UPDATE sessions SET input_revision = 5 WHERE id = :id"), {"id": s.id})
        with holder.begin():
            fresh = get_session(holder, uuid.UUID(s.id), for_update=True)
            assert fresh is held
            assert fresh.input_revision == 5
    finally:
        holder.close()
        other.close()


def test_container_with_invalid_utf8_name_fails_only_its_own_file(new_session):
    from test_parser_schedule_xlsx_hardening import zip_with_invalid_utf8_name

    s = new_session("SPRING")
    broken = zip_with_invalid_utf8_name(other_schedule(1))
    r = s.upload([("SCHEDULE", "a.xlsx", broken), ("SCHEDULE", "b.xlsx", SCHEDULE)])
    result = items(r)
    assert [i["file"]["status"] for i in result] == ["FAILED", "PROCESSED"]
    assert result[0]["file"]["error"]["code"] == "FILE_PARSE_FAILED"
    assert r.json()["data"]["inputChanged"] is True


def test_failed_file_uploaded_again_is_already_present(new_session, db):
    """Повтор FAILED-файлу не займає новий слот: його виправляють заміною (`PUT /files/{id}`)."""
    s = new_session("SPRING")
    first = failed_schedule(s)
    item = items(s.upload([("SCHEDULE", "again.xlsx", NOT_A_TEMPLATE)]))[0]
    assert item["outcome"] == "ALREADY_PRESENT" and item["existingFileId"] == first["id"]
    assert len(schedule_rows(db, s.id)) == 1


def test_existing_inp_again_with_a_new_schedule_in_one_request(new_session, db):
    s = new_session("SPRING")
    items(s.upload([("INP", "inp.pdf", INP)]))
    r = s.upload([("INP", "again.pdf", INP), ("SCHEDULE", "a.xlsx", SCHEDULE)])
    assert [i["outcome"] for i in items(r)] == ["ALREADY_PRESENT", "CREATED"]
    assert r.json()["data"]["inputChanged"] is True
    assert r.json()["meta"]["inputRevision"] == 2
    assert len(schedule_rows(db, s.id)) == 1


def test_same_file_in_two_sessions_is_created_in_both(new_session, db):
    first, second = new_session("SPRING"), new_session("SPRING")
    assert items(first.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))[0]["outcome"] == "CREATED"
    assert items(second.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))[0]["outcome"] == "CREATED"
    assert len(schedule_rows(db, first.id)) == len(schedule_rows(db, second.id)) == 1


def test_replace_renames_the_file_after_its_new_format(new_session):
    s = new_session("SPRING")
    failed = items(s.upload([("SCHEDULE", "x.xlsx", fixture_bytes("schedule_corrupted.xlsx"))]))[0]["file"]
    assert (failed["format"], failed["filename"]) == ("OTHER", "Розклад 1")
    r = s.replace(failed["id"], "fixed.xlsx", SCHEDULE, expected_generation=1)
    assert r.status_code == 200, r.text
    assert (r.json()["data"]["file"]["format"], r.json()["data"]["file"]["filename"]) == ("XLSX", "Розклад 1.xlsx")


def test_replace_is_limited_by_total_records(new_session, db):
    s = new_session("SPRING")
    items(s.upload([("SCHEDULE", "a.xlsx", many_groups_schedule("А", 3000))]))
    failed = failed_schedule(s)
    before = revision(s)
    r = s.replace(failed["id"], "b.xlsx", many_groups_schedule("Б", 3000), expected_generation=1)
    assert r.status_code == 422 and r.json()["error"]["code"] == "IMPORT_LIMIT_EXCEEDED"
    assert [row_["status"] for row_ in schedule_rows(db, s.id)] == ["PROCESSED", "FAILED"]
    assert revision(s) == before


def test_replace_processed_files_messages_name_the_source(session_with_inp, new_session):
    inp_session = session_with_inp("SPRING")
    inp_file = inp_session.input()["files"][0]
    r = inp_session.replace(inp_file["id"], "x.pdf", INP, expected_generation=1)
    assert r.status_code == 422
    assert r.json()["error"]["message"] == "Заміна опрацьованого ІНП поки не підтримується."

    s = new_session("SPRING")
    file = items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))[0]["file"]
    r = s.replace(file["id"], "b.xlsx", other_schedule(), expected_generation=1)
    assert r.status_code == 422
    assert r.json()["error"]["message"] == "Заміна опрацьованого розкладу поки не підтримується."


# ---------------------------------------------------------------------------------------------------------------
# Заміна FAILED-розкладу вмістом, який уже є серед розкладів сесії (ШІ-рев'ю PR #138, зауваження 1;
# Епік 4 §14 п. 7; рішення Т1, 24.11): як і POST, PUT не створює двох однакових джерел.
# ---------------------------------------------------------------------------------------------------------------


def assert_already_present(response) -> None:
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_FAILED"
    assert error["message"] == "Цей файл уже додано."
    assert [(d["path"], d["code"]) for d in error["details"]] == [("/file", "INCONSISTENT_VALUE")]


def test_replace_with_content_of_another_schedule_is_rejected(new_session, db):
    s = new_session("SPRING")
    items(s.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))
    failed = failed_schedule(s)
    before = revision(s)
    assert_already_present(s.replace(failed["id"], "b.xlsx", SCHEDULE, expected_generation=1))
    stored = schedule_rows(db, s.id)
    assert [(r_["status"], r_["generation"]) for r_ in stored] == [("PROCESSED", 1), ("FAILED", 1)]
    assert revision(s) == before


def test_replace_with_content_of_a_failed_schedule_is_rejected_before_the_total_limit(new_session, db):
    """Файл, що став FAILED через сумарний ліміт, теж учасник перевірки дубля (як у `known` для POST)."""
    s = new_session("SPRING")
    items(s.upload([("SCHEDULE", "a.xlsx", many_groups_schedule("А", 3000))]))
    candidate = many_groups_schedule("Б", 3000)  # байти будуються один раз: `build_xlsx` щоразу дає інший хеш
    over_limit = items(s.upload([("SCHEDULE", "b.xlsx", candidate)]))[0]["file"]
    assert over_limit["status"] == "FAILED"
    failed = failed_schedule(s)
    assert_already_present(s.replace(failed["id"], "c.xlsx", candidate, expected_generation=1))
    assert [r_["status"] for r_ in schedule_rows(db, s.id)] == ["PROCESSED", "FAILED", "FAILED"]


def test_replace_with_content_added_in_another_session_is_allowed(new_session):
    other, s = new_session("SPRING"), new_session("SPRING")
    items(other.upload([("SCHEDULE", "a.xlsx", SCHEDULE)]))
    failed = failed_schedule(s)
    r = s.replace(failed["id"], "a.xlsx", SCHEDULE, expected_generation=1)
    assert r.status_code == 200, r.text


def test_replace_with_the_same_content_is_not_a_duplicate_of_itself(new_session, db):
    """Файл не вважається дублем самого себе (`f.id != file_row.id`): файл, що став FAILED через сумарний ліміт,
    розбирається без помилки, тож доходить до перевірки дубля й далі до ліміту (рев'ю PR #138, зауваження 2)."""
    s = new_session("SPRING")
    items(s.upload([("SCHEDULE", "a.xlsx", many_groups_schedule("А", 3000))]))
    candidate = many_groups_schedule("Б", 3000)
    over_limit = items(s.upload([("SCHEDULE", "b.xlsx", candidate)]))[0]["file"]
    assert over_limit["status"] == "FAILED"
    r = s.replace(over_limit["id"], "b.xlsx", candidate, expected_generation=1)
    assert r.status_code == 422 and r.json()["error"]["code"] == "IMPORT_LIMIT_EXCEEDED", r.text
    assert [(r_["status"], r_["generation"]) for r_ in schedule_rows(db, s.id)] == [("PROCESSED", 1), ("FAILED", 1)]
