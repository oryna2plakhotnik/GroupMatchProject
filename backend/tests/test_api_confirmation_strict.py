"""Сувора валідація тіла `POST /input/confirm` (Епік 2, рев'ю PR #151; api.md §6).

Окремий файл: тести Рената (`test_api_confirmation.py`, `test_domain_confirmation.py`) не змінюються. Перевіряються лише
типи полів: `confirmPlanList` - булеве `true`, `periodConfirmations[].generation` - ціле число. Тести БД працюють лише
на `TEST_DATABASE_URL`.
"""

import uuid

import pytest


def _body(**overrides) -> dict:
    return {"confirmPlanList": True, "periodConfirmations": [], **overrides}


def _revision(s) -> int:
    return s.get("/input").json()["meta"]["inputRevision"]


def _paths(response) -> set[str]:
    return {d["path"] for d in response.json()["error"]["details"]}


@pytest.mark.parametrize("value", [1, "true", 1.0, "1"])
def test_confirm_plan_list_rejects_non_boolean_values(session_with_inp, value):
    s = session_with_inp()
    revision = _revision(s)

    r = s.post("/input/confirm", json=_body(confirmPlanList=value))

    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert "/confirmPlanList" in _paths(r), "відмова саме за типом поля, а не за станом даних"
    assert _revision(s) == revision
    assert s.input()["planListConfirmed"] is False


def test_confirm_plan_list_still_accepts_boolean_true(session_with_inp):
    s = session_with_inp()

    r = s.post("/input/confirm", json=_body())

    assert r.status_code == 200, r.text
    assert r.json()["data"]["mutation"]["changed"] is True
    assert s.input()["planListConfirmed"] is True


@pytest.mark.parametrize("generation", ["1", 1.0, True])
def test_period_confirmation_generation_must_be_an_integer(session_with_inp, generation):
    s = session_with_inp()
    revision = _revision(s)
    item = {"fileId": str(uuid.uuid4()), "generation": generation}

    r = s.post("/input/confirm", json=_body(periodConfirmations=[item]))

    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"
    assert "/periodConfirmations/0/generation" in _paths(r)
    assert _revision(s) == revision


def test_integer_generation_passes_the_schema_and_meets_the_service_rule(session_with_inp):
    """Контроль: ціле `generation` проходить схему й відхиляється правилом зрізу (розкладів немає, епік 2 §6.3)."""
    s = session_with_inp()
    item = {"fileId": str(uuid.uuid4()), "generation": 1}

    r = s.post("/input/confirm", json=_body(periodConfirmations=[item]))

    assert r.status_code == 422, r.text
    assert "/periodConfirmations" in _paths(r)
    assert "/periodConfirmations/0/generation" not in _paths(r)
