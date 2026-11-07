"""Ефективний набір і GET /input (US-06; епік §5.3, §9 «API: GET /input»; api.md §3, §6)."""
import json

import pytest
from conftest import FIXTURES

EXPECTED = json.loads((FIXTURES / "inp_sample_2025_2026.expected.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize(("semester", "count"), [("AUTUMN", 7), ("SPRING", 7), ("SUMMER", 2)])
def test_only_disciplines_of_session_semester(session_with_inp, semester, count):
    data = session_with_inp(semester).input()
    names = sorted((d["name"], d["type"]) for d in data["disciplines"])
    expected = sorted((d["name"], d["type"]) for d in EXPECTED["disciplines"] if d["semester"] == semester)
    assert len(data["disciplines"]) == count
    assert names == expected
    assert all(d["semester"] == semester for d in data["disciplines"])


def test_input_shape_for_inp_only(session_with_inp):
    s = session_with_inp()
    data = s.input()
    assert data["period"] == {"semester": "AUTUMN", "weekCount": 14, "effectiveWeekCount": 14}
    assert data["planListConfirmed"] is False
    assert data["readiness"] == "PARTIAL"
    assert len(data["files"]) == 1 and data["files"][0]["status"] == "PROCESSED"
    assert data["groups"] == [] and data["lessons"] == []
    assert data["mappings"] == [] and data["mappingCandidates"] == [] and data["unresolvedRecords"] == []


def test_disciplines_without_schedule(session_with_inp):
    data = session_with_inp().input()
    file_id = data["files"][0]["id"]
    for d in data["disciplines"]:
        assert d["status"] == "NOT_FOUND_IN_SCHEDULE"
        assert d["dataComplete"] is False
        assert d["provenance"]["addedManually"] is False
        assert d["provenance"]["manuallyEditedFields"] == []
        assert [src["fileId"] for src in d["provenance"]["sources"]] == [file_id]


def test_missing_schedule_issue_per_discipline(session_with_inp):
    data = session_with_inp().input()
    issues = [i for i in data["issues"] if i["code"] == "MISSING_SCHEDULE"]
    assert sorted(i["disciplineId"] for i in issues) == sorted(d["id"] for d in data["disciplines"])
    for i in issues:
        assert i["groupId"] is None and i["message"]


def test_session_readiness_matches_input(session_with_inp, new_session):
    assert new_session().get("/session").json()["data"]["readiness"] == "EMPTY"
    s = session_with_inp()
    assert s.get("/session").json()["data"]["readiness"] == "PARTIAL"


def test_reading_does_not_change_revision(session_with_inp):
    s = session_with_inp()
    first = s.get("/input").json()["meta"]["inputRevision"]
    second = s.get("/input").json()["meta"]["inputRevision"]
    assert first == second == 1
