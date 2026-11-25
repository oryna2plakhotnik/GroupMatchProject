"""Підтвердження даних до аналізу (Епік 2, §11; api.md §6; domain-model.md §3.3–§3.5, §4).

Групи й заняття додаються наявними `POST /disciplines/{id}/groups`, `/lessons`. Дані — еталонний ІНП
(7 дисциплін осіннього семестру). Перевіряється лише контракт (`error.code`, `details[].code`, `path` за `api.md`),
а не тексти повідомлень. Тести БД працюють лише на `TEST_DATABASE_URL`.

Позиції «Хвиля 2» (`PATCH /session`, `POST /disciplines`, заміна FAILED-ІНП) мають власні PR і власні тести.
"""

import json
import uuid

from conftest import API
from sqlalchemy import text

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


# --- допоміжні функції ------------------------------------------------------------------------------


def _disciplines(s) -> list[dict]:
    return s.input()["disciplines"]


def _discipline(s, index: int = 0) -> dict:
    return _disciplines(s)[index]


def _add_group(s, discipline_id: str, name: str = "1") -> str:
    r = s.post(f"/disciplines/{discipline_id}/groups", json={"name": name})
    assert r.status_code == 201, r.text
    return r.json()["data"]["groupId"]


def _add_practice(s, discipline_id: str, group_id: str, **overrides) -> str:
    r = s.post(f"/disciplines/{discipline_id}/lessons", json={**PRACTICE, "groupIds": [group_id], **overrides})
    assert r.status_code == 201, r.text
    return r.json()["data"]["lessonId"]


def _add_lecture(s, discipline_id: str) -> str:
    r = s.post(f"/disciplines/{discipline_id}/lessons", json=LECTURE)
    assert r.status_code == 201, r.text
    return r.json()["data"]["lessonId"]


def _confirmed_group(s, discipline_id: str, name: str = "1", **lesson) -> str:
    """Група з практичним заняттям, підтверджена."""
    group_id = _add_group(s, discipline_id, name)
    _add_practice(s, discipline_id, group_id, **lesson)
    r = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True})
    assert r.status_code == 200, r.text
    return group_id


def _no_classes(s, discipline_id: str) -> None:
    """Дисципліна без планових занять (явне підтвердження)."""
    r = s.put(f"/disciplines/{discipline_id}/attendance", json={"value": "NO_SCHEDULED_CLASSES"})
    assert r.status_code == 200, r.text


def _group(s, group_id: str) -> dict:
    return next(g for g in s.input()["groups"] if g["id"] == group_id)


def _discipline_by_id(s, discipline_id: str) -> dict | None:
    return next((d for d in s.input()["disciplines"] if d["id"] == discipline_id), None)


def _server_revision(s) -> int:
    return s.get("/input").json()["meta"]["inputRevision"]


def _issues(s, code: str, **match) -> list[dict]:
    return [i for i in s.input()["issues"] if i["code"] == code and all(i.get(k) == v for k, v in match.items())]


def _confirm_list(s, **body):
    return s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": [], **body})


def _error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code, error
    return error


def _detail_codes(error: dict) -> set[str]:
    return {d["code"] for d in error.get("details", [])}


def _mark_period_unknown(db, s, discipline_id: str) -> None:
    """Запис ІНП із нерозпізнаним семестром (`semester = null`, data-model.md §6.2): payload готується через `db`."""
    with db.begin() as conn:
        payload = conn.execute(
            text("SELECT payload FROM source_files WHERE session_id = :id AND source_type = 'INP'"), {"id": s.id}
        ).scalar_one()
        record = next(d for d in payload["disciplines"] if d["id"] == discipline_id)
        record["semester"] = None
        conn.execute(
            text("UPDATE source_files SET payload = CAST(:p AS jsonb) WHERE session_id = :id AND source_type = 'INP'"),
            {"p": json.dumps(payload), "id": s.id},
        )


# --- PUT /groups/{id}/confirmation ------------------------------------------------------------------


def test_group_with_practice_is_complete_and_completes_the_discipline(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    _add_practice(s, d["id"], group_id)
    assert _group(s, group_id)["status"] == "UNCHECKED_MISSING_DATA"

    r = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert _group(s, group_id)["status"] == "COMPLETE"
    assert _discipline_by_id(s, d["id"])["dataComplete"] is True
    assert _issues(s, "INCOMPLETE_GROUP", groupId=group_id) == []


def test_discipline_is_complete_only_when_all_its_groups_are_complete(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    first = _confirmed_group(s, d["id"], "1")
    second = _add_group(s, d["id"], "2")
    _add_practice(s, d["id"], second, day=4)
    assert _discipline_by_id(s, d["id"])["dataComplete"] is False
    assert s.put(f"/groups/{second}/confirmation", json={"confirmed": True}).status_code == 200
    assert _discipline_by_id(s, d["id"])["dataComplete"] is True
    assert _group(s, first)["status"] == "COMPLETE"


def test_group_without_lessons_cannot_be_confirmed(session_with_inp):
    s = session_with_inp()
    group_id = _add_group(s, _discipline(s)["id"])
    revision = _server_revision(s)
    r = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True})
    _error(r, 409, "GROUP_INCOMPLETE")
    assert _server_revision(s) == revision
    assert _group(s, group_id)["status"] == "UNCHECKED_MISSING_DATA"


def test_group_confirmation_repeat_is_noop_and_unconfirm_reverts(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _confirmed_group(s, d["id"])
    revision = _server_revision(s)

    repeat = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True})
    assert repeat.status_code == 200
    assert repeat.json()["data"]["changed"] is False
    assert _server_revision(s) == revision

    revoke = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": False})
    assert revoke.status_code == 200 and revoke.json()["data"]["changed"] is True
    assert _group(s, group_id)["status"] == "UNCHECKED_MISSING_DATA"
    assert _discipline_by_id(s, d["id"])["dataComplete"] is False
    assert _issues(s, "INCOMPLETE_GROUP", groupId=group_id)

    again = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": False})
    assert again.json()["data"]["changed"] is False


def test_group_confirmation_not_found_cases(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    # Невідома група.
    _error(s.put(f"/groups/{uuid.uuid4()}/confirmation", json={"confirmed": True}), 404, "RESOURCE_NOT_FOUND")
    # Чужа група (інша сесія).
    other = session_with_inp()
    foreign = _confirmed_group(other, _discipline(other)["id"])
    _error(s.put(f"/groups/{foreign}/confirmation", json={"confirmed": True}), 404, "RESOURCE_NOT_FOUND")
    # Група дисципліни, переведеної в інший семестр, поза ефективним набором.
    group_id = _add_group(s, d["id"])
    _add_practice(s, d["id"], group_id)
    assert s.patch(f"/disciplines/{d['id']}", json={"semester": "SPRING"}).status_code == 200
    _error(s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True}), 404, "RESOURCE_NOT_FOUND")


def test_group_confirmation_validation_and_revision(session_with_inp):
    s = session_with_inp()
    group_id = _confirmed_group(s, _discipline(s)["id"])
    for body in ({}, {"confirmed": "maybe"}, {"confirmed": None}, {"confirmed": True, "extra": 1}):
        _error(s.put(f"/groups/{group_id}/confirmation", json=body), 422, "VALIDATION_FAILED")
    no_header = s.client.put(
        f"{API}/groups/{group_id}/confirmation", json={"confirmed": False}, headers={"X-Session-ID": s.id}
    )
    _error(no_header, 428, "PRECONDITION_REQUIRED")
    stale = s.put(f"/groups/{group_id}/confirmation", json={"confirmed": False}, revision=s.revision - 1)
    _error(stale, 412, "INPUT_REVISION_MISMATCH")
    assert _group(s, group_id)["status"] == "COMPLETE", "відхилені запити нічого не змінили"


def test_group_confirmation_of_other_session_is_isolated(session_with_inp):
    a = session_with_inp()
    b = session_with_inp()
    group_id = _confirmed_group(a, _discipline(a)["id"])
    _error(b.put(f"/groups/{group_id}/confirmation", json={"confirmed": False}), 404, "RESOURCE_NOT_FOUND")
    assert _group(a, group_id)["status"] == "COMPLETE"


# --- Вплив додавання заняття на підтвердження -------------------------------------------------------


def test_adding_practice_to_confirmed_group_resets_only_that_group(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    g1 = _confirmed_group(s, d["id"], "1")
    g2 = _confirmed_group(s, d["id"], "2", day=4)
    _add_practice(s, d["id"], g1, day=5)
    assert _group(s, g1)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, g2)["status"] == "COMPLETE"
    assert _discipline_by_id(s, d["id"])["dataComplete"] is False


def test_adding_shared_lecture_resets_all_groups_of_the_discipline_only(session_with_inp):
    s = session_with_inp()
    d, other = _discipline(s, 0), _discipline(s, 1)
    g1 = _confirmed_group(s, d["id"], "1")
    g2 = _confirmed_group(s, d["id"], "2", day=4)
    foreign = _confirmed_group(s, other["id"], "1")
    _add_lecture(s, d["id"])
    assert _group(s, g1)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, g2)["status"] == "UNCHECKED_MISSING_DATA"
    assert _group(s, foreign)["status"] == "COMPLETE", "групи інших дисциплін не змінилися"


def test_adding_a_group_does_not_reset_other_confirmations(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    g1 = _confirmed_group(s, d["id"], "1")
    _add_group(s, d["id"], "2")
    assert _group(s, g1)["status"] == "COMPLETE"


# --- PUT /disciplines/{id}/attendance ---------------------------------------------------------------


def test_no_scheduled_classes_makes_discipline_complete_without_groups(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    assert _issues(s, "MISSING_SCHEDULE", disciplineId=d["id"])
    r = s.put(f"/disciplines/{d['id']}/attendance", json={"value": "NO_SCHEDULED_CLASSES"})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    current = _discipline_by_id(s, d["id"])
    assert current["status"] == "NO_SCHEDULED_CLASSES" and current["dataComplete"] is True
    assert _issues(s, "MISSING_SCHEDULE", disciplineId=d["id"]) == []


def test_attendance_repeat_is_noop_and_regular_restores_computed_status(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    _no_classes(s, d["id"])
    revision = _server_revision(s)
    repeat = s.put(f"/disciplines/{d['id']}/attendance", json={"value": "NO_SCHEDULED_CLASSES"})
    assert repeat.json()["data"]["changed"] is False
    assert _server_revision(s) == revision

    regular = s.put(f"/disciplines/{d['id']}/attendance", json={"value": "REGULAR"})
    assert regular.status_code == 200 and regular.json()["data"]["changed"] is True
    current = _discipline_by_id(s, d["id"])
    assert current["status"] == "NOT_FOUND_IN_SCHEDULE" and current["dataComplete"] is False
    assert _issues(s, "MISSING_SCHEDULE", disciplineId=d["id"])


def test_attendance_validation_and_not_found(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    for body in ({}, {"value": "SOMETIMES"}, {"value": None}, {"value": "REGULAR", "extra": 1}):
        _error(s.put(f"/disciplines/{d['id']}/attendance", json=body), 422, "VALIDATION_FAILED")
    _error(
        s.put(f"/disciplines/{uuid.uuid4()}/attendance", json={"value": "REGULAR"}), 404, "RESOURCE_NOT_FOUND"
    )
    other = session_with_inp()
    _error(
        other.put(f"/disciplines/{d['id']}/attendance", json={"value": "NO_SCHEDULED_CLASSES"}),
        404,
        "RESOURCE_NOT_FOUND",
    )
    assert _discipline_by_id(s, d["id"])["status"] == "NOT_FOUND_IN_SCHEDULE"


def test_lesson_added_to_no_scheduled_discipline_removes_the_flag(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    _no_classes(s, d["id"])
    assert _discipline_by_id(s, d["id"])["status"] == "NO_SCHEDULED_CLASSES"
    group_id = _add_group(s, d["id"])
    _add_practice(s, d["id"], group_id)
    current = _discipline_by_id(s, d["id"])
    assert current["status"] == "CONFIRMED", "додане заняття знімає NO_SCHEDULED_CLASSES (domain-model.md §3.3)"
    assert current["dataComplete"] is False


def test_unchecked_group_of_no_scheduled_discipline_is_visible_but_not_an_issue(session_with_inp):
    """Рішення Т1, 22.11 (§14.4): INCOMPLETE_GROUP не створюється, групи лишаються видимими."""
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    assert _issues(s, "INCOMPLETE_GROUP", groupId=group_id)
    _no_classes(s, d["id"])
    assert _issues(s, "INCOMPLETE_GROUP", disciplineId=d["id"]) == []
    assert _group(s, group_id)["status"] == "UNCHECKED_MISSING_DATA"
    assert _discipline_by_id(s, d["id"])["dataComplete"] is True
    assert _confirm_list(s).json()["data"]["uncheckedGroupIds"] == []


# --- POST /input/confirm ----------------------------------------------------------------------------


def _partial_session(session_with_inp):
    """D0 — підтверджена група; D1 — без планових занять; D2 — лише неповна група; решта — без даних."""
    s = session_with_inp()
    disciplines = _disciplines(s)
    _confirmed_group(s, disciplines[0]["id"])
    _no_classes(s, disciplines[1]["id"])
    unchecked = _add_group(s, disciplines[2]["id"])
    _add_practice(s, disciplines[2]["id"], unchecked)
    return s, disciplines, unchecked


def test_confirm_plan_list_returns_included_unaccounted_and_unchecked(session_with_inp):
    s, disciplines, unchecked_group = _partial_session(session_with_inp)
    r = _confirm_list(s)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    assert data["mutation"]["changed"] is True
    assert data["readiness"] == "PARTIAL", "MISSING_SCHEDULE і INCOMPLETE_GROUP підтвердження не блокують"
    ids = [d["id"] for d in disciplines]
    assert set(data["includedDisciplineIds"]) == {ids[0], ids[1]}
    assert set(data["unaccountedDisciplineIds"]) == set(ids[2:])
    assert data["uncheckedGroupIds"] == [unchecked_group], "групи автоматично не підтверджено"
    assert {i["code"] for i in data["issues"]} >= {"MISSING_SCHEDULE", "INCOMPLETE_GROUP"}
    assert _group(s, unchecked_group)["status"] == "UNCHECKED_MISSING_DATA"
    assert s.input()["planListConfirmed"] is True
    assert s.get("/session").json()["data"]["planListConfirmed"] is True


def test_confirm_plan_list_repeat_is_noop_but_returns_lists(session_with_inp):
    s, _, _ = _partial_session(session_with_inp)
    first = _confirm_list(s).json()["data"]
    revision = _server_revision(s)
    repeat = _confirm_list(s)
    assert repeat.status_code == 200
    data = repeat.json()["data"]
    assert data["mutation"]["changed"] is False
    assert _server_revision(s) == revision
    for key in ("includedDisciplineIds", "unaccountedDisciplineIds", "uncheckedGroupIds"):
        assert data[key] == first[key]


def test_confirm_plan_list_is_rejected_for_empty_input(new_session):
    s = new_session()
    revision = _server_revision(s)
    error = _error(_confirm_list(s), 422, "VALIDATION_FAILED")
    assert "INCONSISTENT_VALUE" in _detail_codes(error)
    assert _server_revision(s) == revision
    assert s.get("/session").json()["data"]["planListConfirmed"] is False


def test_confirm_plan_list_body_validation(session_with_inp):
    s, _, _ = _partial_session(session_with_inp)
    revision = _server_revision(s)
    for body in (
        {"confirmPlanList": False, "periodConfirmations": []},
        {"confirmPlanList": True, "periodConfirmations": [], "extra": 1},
        {"periodConfirmations": []},
    ):
        _error(s.post("/input/confirm", json=body), 422, "VALIDATION_FAILED")
    non_empty = s.post(
        "/input/confirm",
        json={"confirmPlanList": True, "periodConfirmations": [{"fileId": str(uuid.uuid4()), "generation": 1}]},
    )
    error = _error(non_empty, 422, "VALIDATION_FAILED")
    assert any(d["code"] == "INCONSISTENT_VALUE" and d.get("path") == "/periodConfirmations" for d in error["details"])
    assert _server_revision(s) == revision


def test_confirm_plan_list_revision_headers(session_with_inp):
    s, _, _ = _partial_session(session_with_inp)
    no_header = s.client.post(
        f"{API}/input/confirm",
        json={"confirmPlanList": True, "periodConfirmations": []},
        headers={"X-Session-ID": s.id},
    )
    _error(no_header, 428, "PRECONDITION_REQUIRED")
    stale = s.post(
        "/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []}, revision=s.revision - 1
    )
    _error(stale, 412, "INPUT_REVISION_MISMATCH")
    assert s.input()["planListConfirmed"] is False


def test_all_disciplines_resolved_gives_full_readiness(session_with_inp):
    s = session_with_inp()
    disciplines = _disciplines(s)
    assert len(disciplines) == 7
    _confirmed_group(s, disciplines[0]["id"])
    for d in disciplines[1:]:
        assert s.put(f"/disciplines/{d['id']}/attendance", json={"value": "NO_SCHEDULED_CLASSES"}).status_code == 200
    data = _confirm_list(s).json()["data"]
    assert data["readiness"] == "FULL"
    assert data["issues"] == []
    assert data["unaccountedDisciplineIds"] == [] and data["uncheckedGroupIds"] == []
    assert set(data["includedDisciplineIds"]) == {d["id"] for d in disciplines}
    state = s.input()
    assert state["readiness"] == "FULL" and state["issues"] == []
    assert s.get("/session").json()["data"]["readiness"] == "FULL"


# --- PATCH /disciplines/{id} ------------------------------------------------------------------------


def _other_type(discipline: dict) -> str:
    return "ELECTIVE_FREE_CHOICE" if discipline["type"] != "ELECTIVE_FREE_CHOICE" else "MANDATORY"


def test_patch_type_marks_field_as_manually_edited(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    new_type = _other_type(d)
    r = s.patch(f"/disciplines/{d['id']}", json={"type": new_type})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    current = _discipline_by_id(s, d["id"])
    assert current["type"] == new_type
    assert "type" in current["provenance"]["manuallyEditedFields"]
    revision = _server_revision(s)
    same = s.patch(f"/disciplines/{d['id']}", json={"type": new_type})
    assert same.status_code == 200 and same.json()["data"]["changed"] is False
    assert _server_revision(s) == revision


def test_patch_with_current_semester_is_noop(session_with_inp):
    s = session_with_inp("AUTUMN")
    d = _discipline(s)
    revision = _server_revision(s)
    r = s.patch(f"/disciplines/{d['id']}", json={"semester": "AUTUMN"})
    assert r.status_code == 200 and r.json()["data"]["changed"] is False
    assert _server_revision(s) == revision


def test_patch_validation(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    for body in (
        {},
        {"type": "SOMETIMES"},
        {"semester": "WINTER"},
        {"semester": None},
        {"type": None},
        {"type": "MANDATORY", "extra": 1},
    ):
        _error(s.patch(f"/disciplines/{d['id']}", json=body), 422, "VALIDATION_FAILED")
    assert _discipline_by_id(s, d["id"])["provenance"]["manuallyEditedFields"] == []


def test_patch_not_found_foreign_and_other_semester(session_with_inp):
    s = session_with_inp("AUTUMN")
    d = _discipline(s)
    _error(s.patch(f"/disciplines/{uuid.uuid4()}", json={"type": "MANDATORY"}), 404, "RESOURCE_NOT_FOUND")
    other = session_with_inp("AUTUMN")
    _error(other.patch(f"/disciplines/{d['id']}", json={"type": _other_type(d)}), 404, "RESOURCE_NOT_FOUND")
    # Після переведення в інший семестр дисципліна поза ефективним набором: PATCH повертає 404 (§14.2).
    assert s.patch(f"/disciplines/{d['id']}", json={"semester": "SPRING"}).status_code == 200
    _error(s.patch(f"/disciplines/{d['id']}", json={"semester": "AUTUMN"}), 404, "RESOURCE_NOT_FOUND")
    assert _discipline_by_id(s, d["id"]) is None


def test_patch_revision_headers(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    no_header = s.client.patch(
        f"{API}/disciplines/{d['id']}", json={"type": _other_type(d)}, headers={"X-Session-ID": s.id}
    )
    _error(no_header, 428, "PRECONDITION_REQUIRED")
    stale = s.patch(f"/disciplines/{d['id']}", json={"type": _other_type(d)}, revision=s.revision - 1)
    _error(stale, 412, "INPUT_REVISION_MISMATCH")
    assert _discipline_by_id(s, d["id"])["type"] == d["type"]


def test_patch_semester_to_another_removes_discipline_from_the_list(session_with_inp):
    s = session_with_inp("AUTUMN")
    d = _discipline(s)
    r = s.patch(f"/disciplines/{d['id']}", json={"semester": "SPRING"})
    assert r.status_code == 200 and r.json()["data"]["changed"] is True
    assert _discipline_by_id(s, d["id"]) is None
    assert len(_disciplines(s)) == 6


# --- Невизначений семестр дисципліни (DISCIPLINE_PERIOD_UNCONFIRMED) --------------------------------


def test_unknown_semester_blocks_confirmation_until_patched(session_with_inp, db):
    s = session_with_inp("AUTUMN")
    d = _discipline(s)
    _mark_period_unknown(db, s, d["id"])
    current = _discipline_by_id(s, d["id"])
    assert current is not None and current["semester"] is None, "дисципліна видима для уточнення"
    assert _issues(s, "DISCIPLINE_PERIOD_UNCONFIRMED", disciplineId=d["id"])

    revision = _server_revision(s)
    error = _error(_confirm_list(s), 422, "VALIDATION_FAILED")
    assert "INCONSISTENT_VALUE" in _detail_codes(error)
    assert _server_revision(s) == revision
    assert _issues(s, "DISCIPLINE_PERIOD_UNCONFIRMED", disciplineId=d["id"]), "відмова issue не знімає"

    assert s.patch(f"/disciplines/{d['id']}", json={"semester": "AUTUMN"}).status_code == 200
    assert _issues(s, "DISCIPLINE_PERIOD_UNCONFIRMED", disciplineId=d["id"]) == []
    resolved = _discipline_by_id(s, d["id"])
    assert resolved is not None and resolved["semester"] == "AUTUMN"
    assert _confirm_list(s).status_code == 200


def test_unknown_semester_set_to_another_semester_leaves_the_list_and_unblocks_confirmation(session_with_inp, db):
    s = session_with_inp("AUTUMN")
    d = _discipline(s)
    _mark_period_unknown(db, s, d["id"])
    assert s.patch(f"/disciplines/{d['id']}", json={"semester": "SPRING"}).status_code == 200
    assert _discipline_by_id(s, d["id"]) is None
    assert _issues(s, "DISCIPLINE_PERIOD_UNCONFIRMED", disciplineId=d["id"]) == []
    assert _confirm_list(s).status_code == 200


# --- Скидання planListConfirmed ---------------------------------------------------------------------


def test_plan_list_confirmed_reset_only_by_semester_change(session_with_inp):
    s, disciplines, _ = _partial_session(session_with_inp)
    assert _confirm_list(s).status_code == 200
    d = disciplines[3]

    def confirmed() -> bool:
        return s.input()["planListConfirmed"]

    assert confirmed() is True
    assert s.patch(f"/disciplines/{d['id']}", json={"type": _other_type(d)}).status_code == 200
    assert confirmed() is True, "зміна лише type"
    group_id = _add_group(s, d["id"])
    assert confirmed() is True, "додавання групи"
    _add_practice(s, d["id"], group_id)
    assert confirmed() is True, "додавання заняття"
    assert s.put(f"/groups/{group_id}/confirmation", json={"confirmed": True}).status_code == 200
    assert confirmed() is True, "підтвердження групи"
    attendance = s.put(f"/disciplines/{disciplines[4]['id']}/attendance", json={"value": "NO_SCHEDULED_CLASSES"})
    assert attendance.status_code == 200
    assert confirmed() is True, "attendance"
    assert s.patch(f"/disciplines/{d['id']}", json={"semester": "SPRING"}).status_code == 200
    assert confirmed() is False, "зміна semester скидає підтвердження переліку"
    assert s.get("/session").json()["data"]["planListConfirmed"] is False


def test_noop_patch_does_not_reset_plan_list_confirmation(session_with_inp):
    s, disciplines, _ = _partial_session(session_with_inp)
    assert _confirm_list(s).status_code == 200
    assert s.patch(f"/disciplines/{disciplines[3]['id']}", json={"semester": "AUTUMN"}).status_code == 200
    assert s.input()["planListConfirmed"] is True


# --- Ізоляція сесій ---------------------------------------------------------------------------------


def test_session_b_gets_404_for_every_new_operation_on_session_a_entities(session_with_inp):
    a = session_with_inp()
    b = session_with_inp()
    d = _discipline(a)
    group_id = _confirmed_group(a, d["id"])
    revision_a = _server_revision(a)
    _error(b.put(f"/groups/{group_id}/confirmation", json={"confirmed": False}), 404, "RESOURCE_NOT_FOUND")
    _error(
        b.put(f"/disciplines/{d['id']}/attendance", json={"value": "NO_SCHEDULED_CLASSES"}), 404, "RESOURCE_NOT_FOUND"
    )
    _error(b.patch(f"/disciplines/{d['id']}", json={"type": _other_type(d)}), 404, "RESOURCE_NOT_FOUND")
    assert _server_revision(a) == revision_a
    assert _group(a, group_id)["status"] == "COMPLETE"
    assert _discipline_by_id(a, d["id"])["status"] == "CONFIRMED"
