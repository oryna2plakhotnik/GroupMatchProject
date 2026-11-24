"""Ручне додавання: граничні випадки з критеріїв приймання US-09.2 (docs/requirements.md, «US-09.2»; api.md §6).

Доповнює `test_api_manual.py` (його не змінює): там немає перевірки нерозпізнаного позначення тижнів
(«чис.»), кордонів допустимих значень і звернень до чужих чи неіснуючих ресурсів.
"""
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


# --- US-09.2, сценарій «Незрозуміле позначення тижнів» ------------------------------------------


@pytest.mark.parametrize(
    "weeks",
    [
        ["чис."],
        ["знам."],
        "1-14",
        ["1-14"],
        [1.5],
        [None],
        [True],
        "чис.",
        ["1"],
        [1.0],
    ],
    ids=[
        "чис.", "знам.", "рядок-діапазон", "діапазон-у-списку", "дробове", "null", "bool", "рядок-чис.",
        "рядок-номер", "ціле-як-дробове",
    ],
)
def test_unrecognized_weeks_are_not_saved(session_with_inp, weeks):
    """Тижні — лише явний перелік цілих номерів; нічого не зберігається, ревізія не змінюється."""
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    revision = s.revision
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "weeks": weeks})
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert s.get("/session").json()["meta"]["inputRevision"] == revision
    assert s.input()["lessons"] == []


@pytest.mark.parametrize("day", [True, "3", 3.0], ids=["bool", "рядок", "ціле-як-дробове"])
def test_day_must_be_an_integer(session_with_inp, day):
    """`day: true` чи `"3"` не перетворюються мовчки на день тижня (api.md §6: `day: integer`, 1..7)."""
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "day": day})
    assert r.status_code == 422, r.text
    assert s.input()["lessons"] == []


def test_weeks_are_stored_sorted(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    lesson_id = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "weeks": [5, 1, 3]}).json()["data"][
        "lessonId"
    ]
    lesson = next(x for x in s.input()["lessons"] if x["id"] == lesson_id)
    assert lesson["weeks"] == [1, 3, 5]


# --- Кордони допустимих значень ------------------------------------------------------------------


@pytest.mark.parametrize("day", [1, 7])
def test_day_boundaries_are_accepted(session_with_inp, day):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "day": day})
    assert r.status_code == 201, r.text


def test_group_name_of_exactly_100_chars_is_accepted(session_with_inp):
    s = session_with_inp()
    group_id = _add_group(s, _discipline(s)["id"], "x" * 100)
    assert next(g for g in s.input()["groups"] if g["id"] == group_id)["name"] == "x" * 100


def test_group_name_internal_whitespace_is_collapsed(session_with_inp):
    s = session_with_inp()
    group_id = _add_group(s, _discipline(s)["id"], "Група   \t 7")
    assert next(g for g in s.input()["groups"] if g["id"] == group_id)["name"] == "Група 7"


@pytest.mark.parametrize("start, end", [("00:00", "23:59"), ("23:58", "23:59")])
def test_time_range_boundaries_are_accepted(session_with_inp, start, end):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "startTime": start, "endTime": end})
    assert r.status_code == 201, r.text


@pytest.mark.parametrize("value", ["24:00", "10:60", "10:00:00", "1000", "10.00", ""])
def test_malformed_time_is_rejected(session_with_inp, value):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id], "endTime": value})
    assert r.status_code == 422, r.text
    assert s.input()["lessons"] == []


@pytest.mark.parametrize(
    "body", [{"name": None}, {"name": 5}, {"name": ["1"]}, {}], ids=["null", "int", "list", "empty"]
)
def test_group_name_must_be_a_string(session_with_inp, body):
    s = session_with_inp()
    r = s.post(f"/disciplines/{_discipline(s)['id']}/groups", json=body)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"


# --- Групи: помилки посилань ---------------------------------------------------------------------


def test_group_ids_must_be_uuids(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": ["not-a-uuid"]})
    assert r.status_code == 422, r.text
    assert s.input()["lessons"] == []


def test_duplicate_group_ids_in_practice_are_rejected(session_with_inp):
    s = session_with_inp()
    d = _discipline(s)
    group_id = _add_group(s, d["id"])
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [group_id, group_id]})
    assert r.status_code == 422, r.text
    assert any(x["code"] == "DUPLICATE" for x in r.json()["error"]["details"])


def test_practice_for_two_groups_is_one_record(session_with_inp):
    """Одне практичне може стосуватися кількох груп; воно лишається одним записом."""
    s = session_with_inp()
    d = _discipline(s)
    g1, g2 = _add_group(s, d["id"], "1"), _add_group(s, d["id"], "2")
    r = _add_lesson(s, d["id"], {**PRACTICE, "groupIds": [g1, g2]})
    assert r.status_code == 201, r.text
    lessons = s.input()["lessons"]
    assert len(lessons) == 1
    assert sorted(lessons[0]["groupIds"]) == sorted([g1, g2])


# --- Недоступні ресурси: чужий і неіснуючий не розрізняються (US-02, НП-7) ------------------------


def _error_shape(response):
    body = response.json()["error"]
    return response.status_code, body["code"], body["message"], body["details"]


def test_lesson_for_unknown_discipline_is_404(session_with_inp):
    s = session_with_inp()
    r = _add_lesson(s, str(uuid.uuid4()), {**LECTURE})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "RESOURCE_NOT_FOUND"


def test_foreign_discipline_is_indistinguishable_from_unknown(session_with_inp, new_session):
    """Відповідь про чужу дисципліну збігається з відповіддю про неіснуючу: наявність даних не розкривається."""
    a = session_with_inp()
    b = new_session()
    foreign = _discipline(a)["id"]
    unknown = str(uuid.uuid4())

    for send in (
        lambda disc: b.post(f"/disciplines/{disc}/groups", json={"name": "1"}),
        lambda disc: _add_lesson(b, disc, {**LECTURE}),
    ):
        assert _error_shape(send(foreign)) == _error_shape(send(unknown))
    assert a.input()["lessons"] == [] and a.input()["groups"] == []


def test_foreign_group_is_indistinguishable_from_unknown(session_with_inp):
    a = session_with_inp()
    b = session_with_inp()
    foreign_group = _add_group(a, _discipline(a)["id"])
    d = _discipline(b)
    foreign = _add_lesson(b, d["id"], {**PRACTICE, "groupIds": [foreign_group]})
    unknown = _add_lesson(b, d["id"], {**PRACTICE, "groupIds": [str(uuid.uuid4())]})
    assert _error_shape(foreign) == _error_shape(unknown)
    assert b.input()["lessons"] == []


# --- Ручні дані й ревізія ------------------------------------------------------------------------


def test_manual_lessons_of_other_discipline_do_not_leak(session_with_inp):
    s = session_with_inp()
    d0, d1 = _discipline(s, 0), _discipline(s, 1)
    status_before = next(x for x in s.input()["disciplines"] if x["id"] == d1["id"])["status"]
    g0 = _add_group(s, d0["id"])
    _add_lesson(s, d0["id"], {**PRACTICE, "groupIds": [g0]})
    data = s.input()
    other = next(x for x in data["disciplines"] if x["id"] == d1["id"])
    assert other["status"] == status_before
    assert not any(lesson["disciplineId"] == d1["id"] for lesson in data["lessons"])
