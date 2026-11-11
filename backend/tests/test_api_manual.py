"""Ручне додавання груп і занять (US-09.2; епік §5.3–§5.4, §9 «API: ручне додавання»; api.md §6)."""
import uuid

import pytest

PRACTICE = {
    "type": "PRACTICE",
    "day": 3,
    "startTime": "13:30",
    "endTime": "14:50",
    "weeks": list(range(1, 15)),
    "room": None,
    "teacher": None,
}
LECTURE = {**PRACTICE, "type": "LECTURE", "groupIds": [], "day": 1, "startTime": "10:00", "endTime": "11:20"}


def _discipline(s, index: int = 0) -> dict:
    return s.input()["disciplines"][index]


def _add_group(s, discipline_id: str, name: str = "Група 1") -> str:
    r = s.post(f"/disciplines/{discipline_id}/groups", json={"name": name})
    assert r.status_code == 201, r.text
    return r.json()["data"]["groupId"]


def _add_lesson(s, discipline_id: str, body: dict):
    return s.post(f"/disciplines/{discipline_id}/lessons", json=body)


def test_group_and_practice_confirm_discipline(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id]})
    assert r.status_code == 201, r.text
    lesson_id = r.json()["data"]["lessonId"]
    assert r.json()["data"]["mutation"]["changed"] is True

    data = s.input()
    discipline = next(x for x in data["disciplines"] if x["id"] == d["id"])
    group = next(g for g in data["groups"] if g["id"] == group_id)
    lesson = next(lesson for lesson in data["lessons"] if lesson["id"] == lesson_id)
    assert discipline["status"] == "CONFIRMED"
    assert discipline["dataComplete"] is False  # група ще не підтверджена
    assert group["status"] == "UNCHECKED_MISSING_DATA"
    assert group["provenance"]["addedManually"] is True
    assert group["lessonIds"] == [lesson_id]
    assert lesson["provenance"]["addedManually"] is True
    assert lesson["calendarPlacement"] == {"status": "PLACEABLE", "reasons": []}
    assert (lesson["type"], lesson["day"], lesson["startTime"], lesson["endTime"]) == ("PRACTICE", 3, "13:30", "14:50")
    assert lesson["weeks"] == list(range(1, 15))
    assert lesson["groupIds"] == [group_id]
    assert not any(i["code"] == "MISSING_SCHEDULE" and i["disciplineId"] == d["id"] for i in data["issues"])
    assert any(i["code"] == "INCOMPLETE_GROUP" and i["groupId"] == group_id for i in data["issues"])


def test_group_with_lecture_and_practice_has_two_lessons(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lecture_id = _add_lesson(s, d["id"], LECTURE).json()["data"]["lessonId"]
    practice_id = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id]}).json()["data"]["lessonId"]
    group = next(g for g in s.input()["groups"] if g["id"] == group_id)
    assert sorted(group["lessonIds"]) == sorted([lecture_id, practice_id])


def test_shared_lecture_is_one_record_for_all_groups(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    g1 = _add_group(s, d["id"], "1")
    g2 = _add_group(s, d["id"], "2")
    r = _add_lesson(s, d["id"], LECTURE)
    assert r.status_code == 201, r.text
    lectures = [lesson for lesson in s.input()["lessons"] if lesson["type"] == "LECTURE"]
    assert len(lectures) == 1
    assert sorted(lectures[0]["groupIds"]) == sorted([g1, g2])
    assert lectures[0]["disciplineId"] == d["id"]


def test_lecture_alone_confirms_discipline_with_group(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    _add_group(s, d["id"])
    _add_lesson(s, d["id"], LECTURE)
    assert _discipline(s)["status"] == "CONFIRMED"


def test_group_without_lessons_keeps_discipline_incomplete(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    data = s.input()
    discipline = next(x for x in data["disciplines"] if x["id"] == d["id"])
    assert discipline["status"] == "NOT_FOUND_IN_SCHEDULE"
    assert discipline["dataComplete"] is False
    group = next(g for g in data["groups"] if g["id"] == group_id)
    assert group["lessonIds"] == [] and group["status"] == "UNCHECKED_MISSING_DATA"
    assert data["readiness"] == "PARTIAL"


@pytest.mark.parametrize("duplicate", ["Група 1", "група 1", "  Група 1  ", "ГРУПА 1"])
def test_duplicate_group_name(session_with_inp, duplicate):
    s = session_with_inp()
    d = _discipline(s)
    _add_group(s, d["id"], "Група 1")
    revision = s.revision
    r = s.post(f"/disciplines/{d['id']}/groups", json={"name": duplicate})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "GROUP_NAME_CONFLICT"
    assert s.get("/session").json()["meta"]["inputRevision"] == revision


def test_same_group_name_in_other_discipline_is_allowed(session_with_inp):
    s = session_with_inp()
    _add_group(s, _discipline(s, 0)["id"], "1")
    _add_group(s, _discipline(s, 1)["id"], "1")


def test_group_name_is_trimmed(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"], "  Група 7 ")
    assert next(g for g in s.input()["groups"] if g["id"] == group_id)["name"] == "Група 7"


@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
def test_invalid_group_name(session_with_inp, name):
    s = session_with_inp()
    r = s.post(f"/disciplines/{_discipline(s)['id']}/groups", json={"name": name})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"


def test_group_unknown_field_is_rejected(session_with_inp):
    s = session_with_inp()
    r = s.post(f"/disciplines/{_discipline(s)['id']}/groups", json={"name": "1", "extra": True})
    assert r.status_code == 422


def test_group_for_unknown_discipline(session_with_inp):
    s = session_with_inp()
    r = s.post(f"/disciplines/{uuid.uuid4()}/groups", json={"name": "1"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"


def test_group_for_discipline_of_other_semester(session_with_inp, db):
    """Запис ІНП іншого семестру не входить до ефективного набору сесії (data-model.md §8)."""
    from sqlalchemy import text

    s = session_with_inp("AUTUMN")
    with db.connect() as conn:
        payload = conn.execute(
            text("SELECT payload FROM source_files WHERE session_id = :id"), {"id": s.id}
        ).scalar_one()
    spring_record = next(d for d in payload["disciplines"] if d["semester"] == "SPRING")
    assert spring_record["id"] not in {d["id"] for d in s.input()["disciplines"]}
    r = s.post(f"/disciplines/{spring_record['id']}/groups", json={"name": "1"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"


@pytest.mark.parametrize(
    ("patch", "path", "detail_code"),
    [
        ({"endTime": "13:30"}, "/endTime", "INCONSISTENT_VALUE"),
        ({"endTime": "12:00"}, "/endTime", "INCONSISTENT_VALUE"),
        ({"day": 8}, "/day", None),
        ({"day": 0}, "/day", None),
        ({"weeks": [1, 15]}, "/weeks/1", "OUT_OF_RANGE"),
        ({"weeks": [0]}, "/weeks/0", "OUT_OF_RANGE"),
        ({"weeks": []}, "/weeks", None),
        ({"weeks": [1, 1]}, "/weeks", None),
        ({"startTime": "25:00"}, "/startTime", None),
        ({"startTime": "9:00"}, "/startTime", None),
        ({"groupIds": []}, "/groupIds", None),
        ({"extra": 1}, None, None),
    ],
)
def test_lesson_validation(session_with_inp, patch, path, detail_code):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    revision = s.revision
    body = {**PRACTICE, "groupIds": [group_id], **patch}
    r = _add_lesson(s, d["id"], body)
    assert r.status_code == 422, r.text
    error = r.json()["error"]
    assert error["code"] == "VALIDATION_FAILED"
    if path is not None:
        assert any(x["path"] == path for x in error["details"]), error["details"]
    if detail_code is not None:
        assert any(x["path"] == path and x["code"] == detail_code for x in error["details"]), error["details"]
    assert s.get("/session").json()["meta"]["inputRevision"] == revision
    assert s.input()["lessons"] == []


def test_week_limit_uses_effective_week_count(new_session):
    from conftest import fixture_bytes

    s = new_session("AUTUMN", weekCount=10)
    s.upload([("INP", "inp.pdf", fixture_bytes("inp_sample_2025_2026.pdf"))])
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "weeks": [10, 11]})
    assert r.status_code == 422
    assert any(x["path"] == "/weeks/1" and x["code"] == "OUT_OF_RANGE" for x in r.json()["error"]["details"])


def test_lecture_with_groups_is_rejected(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**LECTURE, "groupIds": [group_id]})
    assert r.status_code == 422


def test_practice_with_group_of_other_discipline(session_with_inp):
    s = session_with_inp()
    d0, d1 = _discipline(s, 0), _discipline(s, 1)
    other_group = _add_group(s, d1["id"])
    r = _add_lesson(s, d0["id"], {**PRACTICE, "groupIds": [other_group]})
    assert r.status_code == 422
    assert any(x["code"] == "INVALID_REFERENCE" for x in r.json()["error"]["details"])


def test_practice_with_foreign_session_group(session_with_inp):
    a = session_with_inp()
    b = session_with_inp()
    foreign_group = _add_group(a, _discipline(a)["id"])
    r = _add_lesson(b, _discipline(b)["id"], {**PRACTICE, "groupIds": [foreign_group]})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"
    assert b.input()["lessons"] == []


def test_lesson_optional_room_and_teacher(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    body = {**PRACTICE, "groupIds": [group_id], "room": "1-225", "teacher": "Викладач"}
    lesson_id = _add_lesson(s, d["id"], body).json()["data"]["lessonId"]
    lesson = next(x for x in s.input()["lessons"] if x["id"] == lesson_id)
    assert (lesson["room"], lesson["teacher"]) == ("1-225", "Викладач")


def test_manual_data_survives_new_client(session_with_inp, client):
    """Дані читаються з БД, а не з пам'яті клієнта чи процесу."""
    from fastapi.testclient import TestClient

    from app.main import app

    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id]})
    fresh = TestClient(app)
    r = fresh.get("/api/v1/input", headers={"X-Session-ID": s.id})
    assert r.status_code == 200
    assert any(g["id"] == group_id for g in r.json()["data"]["groups"])
