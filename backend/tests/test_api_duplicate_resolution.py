"""`PUT /input/duplicate-resolution` (Епік 4, 4.6, #179; api.md §6; data-model.md §6.4, §7 `DuplicateDecision`,
§8 крок 4; `docs/epics/04-schedules-mapping.md` §6.4, §11).

Тести зафіксовано до реалізації; потребують `TEST_DATABASE_URL`. Не змінювати й не пропускати.

Контракт, на який спираються тести:

- тіло — `DuplicateDecision`: `recordType` (`GROUP` | `LESSON`), `recordIds` (щонайменше два різні), `decision`
  (`MERGE_SAME` | `KEEP_DISTINCT`); відповідь — 200 `MutationDTO`; менше двох різних записів — 422;
- записи мають існувати в ефективному вході сесії; невідомий або чужий запис — 404 (не розкривається), записи
  GROUP — однієї дисципліни й з однаковою назвою (інакше 422 `INCONSISTENT_VALUE`: збіг назви сам по собі
  записи не об'єднує, суперечливі дані не вирішуються мовчки);
- після рішення зникають `UNRESOLVED_DUPLICATE` (issue, прогалина групи, причина розміщення заняття); групи
  `KEEP_DISTINCT` лишає окремі записи, `MERGE_SAME` обʼєднує їх в одну групу з усіма джерелами й різними заняттями
  (рішення координаторки 03.12, #198; див. `test_api_duplicate_merge.py`); групу можна підтвердити;
- повтор того самого рішення — no-op (`changed = false`, ревізія не змінюється); інше рішення для тієї самої
  множини записів замінює попереднє;
- рішення стосується лише названих записів.
"""

import pytest
from test_api_confirmation_schedule import (
    COURSE,
    confirm_group,
    group_of,
    map_math,
    schedule_of,
    session_with,
)
from test_api_corrections_imported import stored_changes
from test_api_mapping import MATH_STATISTICS, assert_error, discipline_id, revision
from test_parser_schedule_xlsx import row

PATH = "/input/duplicate-resolution"


def two_files(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    s = session_with(new_session, first, second)
    data = map_math(s)
    ids = [g["id"] for g in data["groups"] if g["name"] == "1"]
    assert len(ids) == 2
    return s, ids


def decide(s, record_ids, decision="MERGE_SAME", record_type="GROUP", revision=None):
    return s.put(
        PATH, json={"recordType": record_type, "recordIds": record_ids, "decision": decision}, revision=revision
    )


def duplicate_issues(data: dict) -> list[dict]:
    return [i for i in data["issues"] if i["code"] == "UNRESOLVED_DUPLICATE"]


@pytest.mark.parametrize("decision", ["MERGE_SAME", "KEEP_DISTINCT"])
def test_decision_resolves_duplicate(new_session, decision):
    s, ids = two_files(new_session)
    assert len(duplicate_issues(s.input())) == 2
    before = revision(s)

    r = decide(s, ids, decision)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert revision(s) == before + 1
    data = s.input()
    assert duplicate_issues(data) == []
    groups = {g["id"] for g in data["groups"] if g["name"] == "1"}
    if decision == "KEEP_DISTINCT":
        assert groups == set(ids), "записи не зливаються мовчки"
    else:
        assert len(groups) == 1 and groups <= set(ids), "MERGE_SAME обʼєднує записи в одну групу"
    for group in groups:
        assert not [i for i in duplicate_issues(data) if i["groupId"] == group], "issue дубля для групи немає"
        assert confirm_group(s, group).status_code == 200


def test_merge_same_keeps_sources_and_distinct_lessons(new_session):
    s, ids = two_files(new_session)
    before = s.input()
    lessons_before = {x["id"]: x["day"] for x in before["lessons"] if set(x["groupIds"]) & set(ids)}
    sources_before = {g: group_of(before, g)["provenance"]["sources"] for g in ids}

    assert decide(s, ids, "MERGE_SAME").status_code == 200

    after = s.input()
    assert {x["id"]: x["day"] for x in after["lessons"] if set(x["groupIds"]) & set(ids)} == lessons_before
    assert len({d for d in lessons_before.values()}) == 2, "заняття з різних файлів різні"
    [merged] = [g for g in after["groups"] if g["name"] == "1"]
    assert merged["provenance"]["sources"] == [src for g in ids for src in sources_before[g]] != []
    for x in after["lessons"]:
        if set(x["groupIds"]) & set(ids):
            assert "UNRESOLVED_DUPLICATE" not in x["calendarPlacement"]["reasons"]


def test_repeated_decision_is_noop(new_session):
    s, ids = two_files(new_session)
    assert decide(s, ids).status_code == 200
    before = revision(s)

    r = decide(s, list(reversed(ids)))

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is False
    assert revision(s) == before


def test_other_decision_replaces_previous_one(new_session, db):
    s, ids = two_files(new_session)
    assert decide(s, ids, "MERGE_SAME").status_code == 200

    r = decide(s, ids, "KEEP_DISTINCT")

    assert r.status_code == 200 and r.json()["data"]["changed"] is True
    decisions = stored_changes(db, s)["duplicateDecisions"]
    assert len(decisions) == 1
    assert decisions[0]["decision"] == "KEEP_DISTINCT" and set(decisions[0]["recordIds"]) == set(ids)
    assert duplicate_issues(s.input()) == []


def test_same_name_in_different_disciplines_is_not_merged(new_session):
    from test_api_corrections_imported import OPTIMIZATION

    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    third = schedule_of(row(course=f"{OPTIMIZATION}, Тестенко А.Б.", group="1", weeks="2-11", day="Середа"))
    s = session_with(new_session, first, second, third)
    data = map_math(s)
    course_ids = [c["id"] for c in data["scheduleCourses"] if c["name"] == OPTIMIZATION]
    opt = discipline_id(data, OPTIMIZATION)
    assert s.put(f"/disciplines/{opt}/mapping", json={"courseRecordIds": course_ids}).status_code == 200
    data = s.input()
    math_group = next(g["id"] for g in data["groups"] if g["disciplineId"] == discipline_id(data, MATH_STATISTICS))
    other = next(g["id"] for g in data["groups"] if g["disciplineId"] == opt)
    assert group_of(data, other)["name"] == "1", "та сама назва групи в іншій дисципліні"
    before = revision(s)

    r = decide(s, [math_group, other])

    assert_error(r, 422, "VALIDATION_FAILED")
    assert revision(s) == before
    after = s.input()
    assert len(duplicate_issues(after)) == 2, "дубль лишається нерозв'язаним"
    assert {g["id"] for g in after["groups"] if g["disciplineId"] == opt} == {other}, "групи не злилися"


def test_decision_covers_only_named_records(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"), row(course=COURSE, group="2", weeks="2-11"))
    second = schedule_of(
        row(course=COURSE, group="1", weeks="2-11", day="Вівторок"),
        row(course=COURSE, group="2", weeks="2-11", day="Вівторок"),
    )
    s = session_with(new_session, first, second)
    data = map_math(s)
    by_name = {n: [g["id"] for g in data["groups"] if g["name"] == n] for n in ("1", "2")}

    assert decide(s, by_name["1"]).status_code == 200

    flagged = {i["groupId"] for i in duplicate_issues(s.input())}
    assert flagged == set(by_name["2"])


@pytest.mark.parametrize("record_ids", [[], ["x"], ["same", "same"]])
def test_fewer_than_two_distinct_records_is_422(new_session, record_ids):
    s, ids = two_files(new_session)
    record_ids = [ids[0] if r in ("x", "same") else r for r in record_ids]
    before = revision(s)

    assert_error(decide(s, record_ids), 422, "VALIDATION_FAILED")

    assert revision(s) == before


@pytest.mark.parametrize(
    "body",
    [
        {"recordType": "DISCIPLINE", "decision": "MERGE_SAME"},
        {"recordType": "GROUP", "decision": "MERGE"},
        {"recordType": "GROUP"},
        {"recordType": "GROUP", "decision": "MERGE_SAME", "extra": 1},
    ],
)
def test_invalid_body_is_422(new_session, body):
    s, ids = two_files(new_session)
    before = revision(s)

    r = s.put(PATH, json={"recordIds": ids, **body})

    assert_error(r, 422, "VALIDATION_FAILED")
    assert revision(s) == before


def test_unknown_record_is_404(new_session):
    s, ids = two_files(new_session)
    before = revision(s)

    r = decide(s, [ids[0], "00000000-0000-4000-8000-000000000000"])

    assert_error(r, 404, "RESOURCE_NOT_FOUND")
    assert revision(s) == before


def test_record_of_another_session_is_404(new_session):
    owner, owner_ids = two_files(new_session)
    other, _ = two_files(new_session)
    before = revision(owner)

    assert_error(decide(other, owner_ids), 404, "RESOURCE_NOT_FOUND")

    assert revision(owner) == before
    assert len(duplicate_issues(owner.input())) == 2


def test_non_duplicate_pair_of_same_discipline_is_422(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="2", weeks="2-11", day="Вівторок"))
    s = session_with(new_session, first, second)
    data = map_math(s)
    ids = [g["id"] for g in data["groups"]]

    assert_error(decide(s, ids), 422, "VALIDATION_FAILED")


def test_stale_revision_is_412_and_changes_nothing(new_session):
    s, ids = two_files(new_session)
    stale = revision(s) - 1

    assert_error(decide(s, ids, revision=stale), 412, "INPUT_REVISION_MISMATCH")

    assert len(duplicate_issues(s.input())) == 2


# --- заміна файлу й рішення щодо дублів (US-05.2; api.md §5) ------------------------------------------------


def schedule_file(s, index: int) -> dict:
    """Файл розкладу за порядком завантаження (0 — перший)."""
    return [f for f in s.input()["files"] if f["sourceType"] == "SCHEDULE"][index]


def test_replacement_counts_and_removes_decisions_of_replaced_file(new_session, db):
    from test_api_replacement import put_replace

    s, ids = two_files(new_session)
    assert decide(s, ids).status_code == 200
    first = schedule_file(s, 0)

    impact = s.get(f"/files/{first['id']}/replacement-impact")
    assert impact.status_code == 200, impact.text
    assert impact.json()["data"]["affectedDuplicateDecisionCount"] == 1

    r = put_replace(s, first, schedule_of(row(course=COURSE, group="3", weeks="2-11")), accept=True)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["removedDependentChanges"]["duplicateDecisionCount"] == 1
    assert stored_changes(db, s)["duplicateDecisions"] == []


def test_replacement_of_unrelated_file_keeps_decisions(new_session, db):
    from test_api_replacement import put_replace

    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    third = schedule_of(row(course=COURSE, group="5", weeks="2-11", day="Середа"))
    s = session_with(new_session, first, second, third)
    data = map_math(s)
    ids = [g["id"] for g in data["groups"] if g["name"] == "1"]
    decided_files = {src["fileId"] for g in ids for src in group_sources(s, g)}
    assert decide(s, ids).status_code == 200
    unrelated = next(f for f in s.input()["files"] if f["sourceType"] == "SCHEDULE" and f["id"] not in decided_files)

    assert s.get(f"/files/{unrelated['id']}/replacement-impact").json()["data"]["affectedDuplicateDecisionCount"] == 0
    r = put_replace(s, unrelated, schedule_of(row(course=COURSE, group="6", weeks="2-11")), accept=True)

    assert r.status_code == 200, r.text
    assert r.json()["data"]["removedDependentChanges"]["duplicateDecisionCount"] == 0
    assert len(stored_changes(db, s)["duplicateDecisions"]) == 1


def group_sources(s, group: str) -> list[dict]:
    return group_of(s.input(), group)["provenance"]["sources"]
