"""GET /input із записами розкладу (Епік 4, 4.2, #92; api.md §3 GroupDTO, LessonDTO, CalendarPlacementDTO,
ProvenanceDTO, UnresolvedRecordDTO). Тести зафіксовано до реалізації. Потребують тестової БД (`TEST_DATABASE_URL`).

`PUT /disciplines/{id}/mapping` додає частина B4b, тому підтверджене зіставлення тут записується прямо в
`workspaces.changes` у форматі `data-model.md` §7 (`Mapping`). Правила ефективного набору перевіряє
`test_domain_effective_schedule.py`; тут — лише що сервіс віддає їх у DTO.
"""
import json

from conftest import fixture_bytes
from sqlalchemy import text

SCHEDULE = fixture_bytes("schedule_sample.xlsx")
INP = fixture_bytes("inp_sample_2025_2026.pdf")
DISCIPLINE = "Математична статистика"


def set_mappings(db, session_id: str, mappings: list[dict]) -> None:
    with db.begin() as conn:
        changes = conn.execute(
            text("SELECT changes FROM workspaces WHERE session_id = :id"), {"id": session_id}
        ).scalar_one()
        changes["mappings"] = mappings
        conn.execute(
            text("UPDATE workspaces SET changes = CAST(:changes AS jsonb) WHERE session_id = :id"),
            {"id": session_id, "changes": json.dumps(changes)},
        )


def session_with_mapping(new_session, db):
    s = new_session("SPRING")
    r = s.upload([("INP", "inp.pdf", INP), ("SCHEDULE", "a.xlsx", SCHEDULE)])
    assert r.status_code == 200, r.text
    data = s.input()
    discipline = next(d for d in data["disciplines"] if d["name"] == DISCIPLINE)
    course = next(c for c in data["scheduleCourses"] if c["name"] == DISCIPLINE)
    set_mappings(db, s.id, [{"disciplineId": discipline["id"], "courseRecordIds": [course["id"]]}])
    return s, discipline, course


def test_input_returns_groups_and_lessons_of_mapped_course(new_session, db):
    s, discipline, _ = session_with_mapping(new_session, db)
    data = s.input()
    schedule_file = next(f for f in data["files"] if f["sourceType"] == "SCHEDULE")

    current = next(d for d in data["disciplines"] if d["id"] == discipline["id"])
    assert current["status"] == "CONFIRMED"
    groups = [g for g in data["groups"] if g["disciplineId"] == discipline["id"]]
    lessons = [x for x in data["lessons"] if x["disciplineId"] == discipline["id"]]
    assert sorted(g["name"] for g in groups) == ["1", "2"]
    assert sorted(x["type"] for x in lessons) == ["LECTURE", "PRACTICE", "PRACTICE"]

    for item in groups + lessons:
        provenance = item["provenance"]
        assert provenance["addedManually"] is False and provenance["manuallyEditedFields"] == []
        [source] = provenance["sources"]
        assert source["fileId"] == schedule_file["id"]
        assert source["generation"] == schedule_file["generation"]
        assert source["sourceRecordId"] == item["id"], "id імпортованого запису = id запису знімка"
        assert source["location"].startswith("Аркуш ")

    [lecture] = [x for x in lessons if x["type"] == "LECTURE"]
    assert sorted(lecture["groupIds"]) == sorted(g["id"] for g in groups)
    for x in lessons:
        assert x["calendarPlacement"] == {"status": "PLACEABLE", "reasons": []}
        assert x["day"] is not None and x["weeks"]
    for g in groups:
        assert g["status"] == "UNCHECKED_MISSING_DATA"
        assert set(g["lessonIds"]) == {x["id"] for x in lessons if g["id"] in x["groupIds"]}

    assert data["unresolvedRecords"] == []
    assert data["period"]["effectiveWeekCount"] == 15
    assert discipline["id"] not in {c["disciplineId"] for c in data["mappingCandidates"]}


def test_input_with_mapping_is_deterministic(new_session, db):
    s, _, _ = session_with_mapping(new_session, db)
    assert s.input() == s.input()


def test_input_shows_unplaced_lessons_issues_and_unresolved_records(new_session, db):
    """DTO для неповних даних: UNPLACED із причинами, issues і unresolvedRecords (api.md §3)."""
    from test_parser_schedule_xlsx import build_xlsx, row

    course = "Математична статистика, Тестенко А.Б."
    content = build_xlsx(
        [
            row(course=course, group="1", weeks=None),
            row(course=course, group="2", day="Вівторок"),
            row(course=None, group="1", weeks="2-3", day="Середа"),
        ]
    )
    s = new_session("SPRING")
    r = s.upload([("INP", "inp.pdf", INP), ("SCHEDULE", "partial.xlsx", content)])
    assert r.status_code == 200, r.text
    data = s.input()
    schedule_file = next(f for f in data["files"] if f["sourceType"] == "SCHEDULE")

    [record] = data["unresolvedRecords"]
    assert record["fileId"] == schedule_file["id"] and record["disciplineId"] is None
    assert record["code"] == "UNRESOLVED_MEMBERSHIP" and record["groupIds"] == []
    assert record["location"] and record["message"]
    assert [i["recordId"] for i in data["issues"] if i["code"] == "UNRESOLVED_MEMBERSHIP"] == [record["id"]]

    discipline = next(d for d in data["disciplines"] if d["name"] == DISCIPLINE)
    [mapped_course] = [c for c in data["scheduleCourses"] if c["name"] == DISCIPLINE]
    set_mappings(db, s.id, [{"disciplineId": discipline["id"], "courseRecordIds": [mapped_course["id"]]}])
    data = s.input()

    lessons = [x for x in data["lessons"] if x["disciplineId"] == discipline["id"]]
    unplaced = [x for x in lessons if x["calendarPlacement"]["status"] == "UNPLACED"]
    assert len(lessons) == 2 and len(unplaced) == 1
    assert unplaced[0]["calendarPlacement"]["reasons"] == ["MISSING_WEEKS"]
    assert unplaced[0]["weeks"] is None, "невідомі тижні не заповнюються"
    group_ids = {g["id"] for g in data["groups"] if g["disciplineId"] == discipline["id"]}
    incomplete = {i["groupId"] for i in data["issues"] if i["code"] == "INCOMPLETE_GROUP"}
    assert group_ids <= incomplete
