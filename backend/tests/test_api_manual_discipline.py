"""POST /disciplines — ручне відновлення пропущеного пункту ІНП (Епік 2, 2.5; api.md §6; US-09.2)."""
import uuid

import pytest
from conftest import API, if_match


def _add(s, **over):
    body = {"name": "Теорія ігор", "type": "ELECTIVE_FREE_CHOICE", "confirmedPresentInInp": True, **over}
    return s.post("/disciplines", json=body)


def _confirm_list(s):
    return s.post("/input/confirm", json={"confirmPlanList": True, "periodConfirmations": []})


def _names(s) -> list[str]:
    return [d["name"] for d in s.input()["disciplines"]]


def test_add_discipline_appears_in_input_with_session_semester(session_with_inp):
    s = session_with_inp()
    before = len(s.input()["disciplines"])
    revision = s.get("/session").json()["meta"]["inputRevision"]
    r = _add(s)
    assert r.status_code == 201, r.text
    data = r.json()["data"]
    assert data["mutation"]["changed"] is True
    assert data["mutation"]["affectedEntityIds"] == [data["disciplineId"]]
    assert r.json()["meta"]["inputRevision"] == revision + 1

    result = s.input()
    assert len(result["disciplines"]) == before + 1
    added = next(d for d in result["disciplines"] if d["id"] == data["disciplineId"])
    assert (added["name"], added["type"], added["semester"]) == ("Теорія ігор", "ELECTIVE_FREE_CHOICE", "AUTUMN")
    assert added["provenance"]["addedManually"] is True
    assert added["provenance"]["sources"] == []


def test_semester_comes_from_session(new_session):
    s = new_session("SPRING")
    r = _add(s)
    assert r.status_code == 201, r.text
    added = next(d for d in s.input()["disciplines"] if d["id"] == r.json()["data"]["disciplineId"])
    assert added["semester"] == "SPRING"


def test_type_may_be_null(session_with_inp):
    s = session_with_inp()
    r = _add(s, type=None)
    assert r.status_code == 201, r.text
    added = next(d for d in s.input()["disciplines"] if d["id"] == r.json()["data"]["disciplineId"])
    assert added["type"] is None


def test_type_is_required_field(session_with_inp):
    s = session_with_inp()
    r = s.post("/disciplines", json={"name": "Х", "confirmedPresentInInp": True})
    assert r.status_code == 422
    assert any(d["path"] == "/type" and d["code"] == "REQUIRED" for d in r.json()["error"]["details"])


def test_name_is_normalized(session_with_inp):
    s = session_with_inp()
    r = _add(s, name="  Теорія    ігор  \t")
    assert r.status_code == 201, r.text
    assert "Теорія ігор" in _names(s)


def test_empty_name_is_required_error(session_with_inp):
    s = session_with_inp()
    revision = s.get("/session").json()["meta"]["inputRevision"]
    for name in ["", "   ", "\t\n"]:
        r = _add(s, name=name)
        assert r.status_code == 422, r.text
        assert r.json()["error"]["code"] == "VALIDATION_FAILED"
        assert any(d["path"] == "/name" and d["code"] == "REQUIRED" for d in r.json()["error"]["details"])
    assert s.get("/session").json()["meta"]["inputRevision"] == revision


def test_name_length_limit_is_200_after_normalization(session_with_inp):
    s = session_with_inp()
    assert _add(s, name="а" * 200).status_code == 201
    r = _add(s, name="б" * 201)
    assert r.status_code == 422
    assert any(d["path"] == "/name" and d["code"] == "OUT_OF_RANGE" for d in r.json()["error"]["details"])
    # Пробіли, що зникають після нормалізації, довжину не збільшують.
    assert _add(s, name="в" * 100 + "    " + "в" * 90).status_code == 201


def test_duplicate_name_is_rejected_case_insensitively(session_with_inp):
    s = session_with_inp()
    existing = s.input()["disciplines"][0]["name"]
    revision = s.get("/session").json()["meta"]["inputRevision"]
    r = _add(s, name=existing.upper())
    assert r.status_code == 422, r.text
    assert any(d["path"] == "/name" and d["code"] == "INCONSISTENT_VALUE" for d in r.json()["error"]["details"])
    assert _add(s, name="Нова дисципліна").status_code == 201
    again = _add(s, name="  нова   ДИСЦИПЛІНА ")
    assert again.status_code == 422
    assert s.get("/session").json()["meta"]["inputRevision"] == revision + 1


@pytest.mark.parametrize("value", [False, 1, "true", None, 0])
def test_confirmed_present_in_inp_must_be_boolean_true(session_with_inp, value):
    s = session_with_inp()
    revision = s.get("/session").json()["meta"]["inputRevision"]
    before = _names(s)
    r = _add(s, confirmedPresentInInp=value)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert _names(s) == before
    assert s.get("/session").json()["meta"]["inputRevision"] == revision


def test_missing_confirmation_is_422(session_with_inp):
    s = session_with_inp()
    r = s.post("/disciplines", json={"name": "Х", "type": None})
    assert r.status_code == 422
    assert any(d["path"] == "/confirmedPresentInInp" and d["code"] == "REQUIRED" for d in r.json()["error"]["details"])


def test_unknown_fields_are_rejected(session_with_inp):
    s = session_with_inp()
    r = _add(s, semester="SPRING")
    assert r.status_code == 422, r.text


def test_add_discipline_resets_plan_list_confirmation(session_with_inp):
    s = session_with_inp()
    assert _confirm_list(s).status_code == 200
    assert s.input()["planListConfirmed"] is True
    assert _add(s).status_code == 201
    assert s.input()["planListConfirmed"] is False
    assert s.get("/session").json()["data"]["planListConfirmed"] is False


def test_added_discipline_can_get_groups_and_lessons(session_with_inp):
    s = session_with_inp()
    discipline_id = _add(s).json()["data"]["disciplineId"]
    g = s.post(f"/disciplines/{discipline_id}/groups", json={"name": "1"})
    assert g.status_code == 201, g.text


def test_manual_discipline_semester_cannot_differ_from_session(session_with_inp):
    s = session_with_inp()
    discipline_id = _add(s).json()["data"]["disciplineId"]
    revision = s.get("/session").json()["meta"]["inputRevision"]
    r = s.patch(f"/disciplines/{discipline_id}", json={"semester": "SPRING"})
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert any(d["path"] == "/semester" and d["code"] == "INCONSISTENT_VALUE" for d in r.json()["error"]["details"])
    assert s.get("/session").json()["meta"]["inputRevision"] == revision


def test_manual_discipline_type_can_be_changed(session_with_inp):
    s = session_with_inp()
    discipline_id = _add(s, type="MANDATORY").json()["data"]["disciplineId"]
    assert s.patch(f"/disciplines/{discipline_id}", json={"type": "ELECTIVE_PROFESSIONAL"}).status_code == 200
    added = next(d for d in s.input()["disciplines"] if d["id"] == discipline_id)
    assert added["type"] == "ELECTIVE_PROFESSIONAL"


def test_manual_discipline_same_semester_patch_is_noop(session_with_inp):
    s = session_with_inp()
    discipline_id = _add(s).json()["data"]["disciplineId"]
    r = s.patch(f"/disciplines/{discipline_id}", json={"semester": "AUTUMN"})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False


def test_without_if_match_is_428(session_with_inp):
    s = session_with_inp()
    r = s.client.post(
        f"{API}/disciplines", json={"name": "Х", "type": None, "confirmedPresentInInp": True}, headers=s.headers()
    )
    assert r.status_code == 428
    assert r.json()["error"]["code"] == "PRECONDITION_REQUIRED"


def test_stale_revision_is_412_and_adds_nothing(session_with_inp):
    s = session_with_inp()
    assert _add(s, name="Перша").status_code == 201
    before = _names(s)
    r = s.client.post(
        f"{API}/disciplines",
        json={"name": "Друга", "type": None, "confirmedPresentInInp": True},
        headers=s.headers(0),
    )
    assert r.status_code == 412
    assert r.json()["error"]["code"] == "INPUT_REVISION_MISMATCH"
    assert _names(s) == before


def test_unknown_session_is_not_found(session_with_inp):
    s = session_with_inp()
    r = s.client.post(
        f"{API}/disciplines",
        json={"name": "Х", "type": None, "confirmedPresentInInp": True},
        headers={"X-Session-ID": str(uuid.uuid4()), **if_match(0)},
    )
    assert r.status_code == 404


def test_session_isolation(session_with_inp):
    a, b = session_with_inp(), session_with_inp()
    before = _names(b)
    assert _add(a, name="Лише в A").status_code == 201
    assert _names(b) == before
