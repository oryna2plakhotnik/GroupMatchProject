"""Рішення щодо дублів: кластер із трьох файлів, заміна перетинних рішень і `LESSON` (Епік 4, 4.6, #179, рев'ю PR #194).

Окремий файл: доповнює `test_api_duplicate_resolution.py` (зафіксований), не змінюючи його. Потребує
`TEST_DATABASE_URL`.

- рішення покриває лише названі записи; кластер із трьох файлів вирішується разом;
- нове рішення замінює попередні, що перетинаються з ним за записами; записи замінених рішень входять до
  `affectedEntityIds`, а ті, що лишились без рішення, знову є `UNRESOLVED_DUPLICATE`;
- `LESSON`-рішення зберігається (дублі занять не виявляються, епік 4 §14 п. 24) і не змінює дублів груп.
"""

from test_api_confirmation_schedule import COURSE, map_math, schedule_of, session_with
from test_api_corrections_imported import stored_changes
from test_api_duplicate_resolution import PATH, decide, duplicate_issues
from test_api_mapping import revision
from test_parser_schedule_xlsx import row


def three_files(new_session):
    files = [
        schedule_of(row(course=COURSE, group="1", weeks="2-11", day=day, room=room))
        for day, room in (("Понеділок", "1-101"), ("Вівторок", "2-202"), ("Середа", "3-303"))
    ]
    s = session_with(new_session, *files)
    data = map_math(s)
    ids = [g["id"] for g in data["groups"] if g["name"] == "1"]
    assert len(ids) == 3
    return s, ids


def flagged(s) -> set[str]:
    return {i["groupId"] for i in duplicate_issues(s.input())}


def test_cluster_of_three_is_resolved_by_one_decision_for_all_records(new_session):
    s, ids = three_files(new_session)
    assert flagged(s) == set(ids)

    assert decide(s, ids).status_code == 200

    assert flagged(s) == set()


def test_decision_for_two_of_three_leaves_the_third_unresolved(new_session):
    s, ids = three_files(new_session)

    assert decide(s, ids[:2]).status_code == 200

    assert flagged(s) == {ids[2]}


def test_new_decision_replaces_overlapping_ones_and_reports_all_affected_records(new_session, db):
    s, ids = three_files(new_session)
    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200
    assert flagged(s) == set()

    r = decide(s, ids[:2], "MERGE_SAME")

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True
    assert set(r.json()["data"]["affectedEntityIds"]) == set(ids), "C знову нерозв'язаний дубль: входить до змінених"
    decisions = stored_changes(db, s)["duplicateDecisions"]
    assert [(d["decision"], set(d["recordIds"])) for d in decisions] == [("MERGE_SAME", set(ids[:2]))]
    assert flagged(s) == {ids[2]}


def test_non_overlapping_decisions_are_kept_together(new_session, db):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"), row(course=COURSE, group="2", weeks="2-11"))
    second = schedule_of(
        row(course=COURSE, group="1", weeks="2-11", day="Вівторок"),
        row(course=COURSE, group="2", weeks="2-11", day="Вівторок"),
    )
    s = session_with(new_session, first, second)
    data = map_math(s)
    by_name = {n: [g["id"] for g in data["groups"] if g["name"] == n] for n in ("1", "2")}

    assert decide(s, by_name["1"], "MERGE_SAME").status_code == 200
    assert decide(s, by_name["2"], "KEEP_DISTINCT").status_code == 200

    assert len(stored_changes(db, s)["duplicateDecisions"]) == 2
    assert flagged(s) == set()


def test_lesson_decision_is_stored_without_effect_on_group_duplicates(new_session, db):
    s, ids = three_files(new_session)
    lessons = [x["id"] for x in s.input()["lessons"] if x["groupIds"][0] in ids][:2]
    assert len(lessons) == 2
    before = revision(s)

    r = s.put(PATH, json={"recordType": "LESSON", "recordIds": lessons, "decision": "MERGE_SAME"})

    assert r.status_code == 200, r.text
    assert r.json()["data"]["changed"] is True and revision(s) == before + 1
    [stored] = stored_changes(db, s)["duplicateDecisions"]
    assert stored["recordType"] == "LESSON" and set(stored["recordIds"]) == set(lessons)
    assert flagged(s) == set(ids), "дублі груп лишаються: дублі занять не виявляються (п. 24 §14)"


def test_late_fourth_file_is_resolved_by_decision_for_whole_cluster(new_session):
    """Група з нового розкладу знову позначена дублем; рішення для всього кластера знімає позначку з усіх."""
    s, ids = three_files(new_session)
    assert decide(s, ids).status_code == 200
    assert flagged(s) == set()
    fourth = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Четвер", room="4-404"))
    assert s.upload([("SCHEDULE", "s3.xlsx", fourth)]).status_code in (200, 201, 207)
    data = map_math(s)
    groups = [g["id"] for g in data["groups"] if g["name"] == "1"]
    assert len(groups) == 2, "три вирішені записи обʼєднано в одну групу; четверта — нова"
    new = next(g for g in groups if g not in ids)
    all_ids = [*ids, new]  # рішення охоплює записи всіх файлів кластера
    assert flagged(s) == {new}, "позначена лише нова група: решта вже вирішена"

    assert decide(s, all_ids).status_code == 200

    assert flagged(s) == set()
