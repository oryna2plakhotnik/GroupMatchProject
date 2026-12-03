"""Обʼєднання груп після `PUT /input/duplicate-resolution` з `MERGE_SAME` (Епік 4, 4.6; #198; data-model.md §7, §8
крок 4; `docs/epics/04-schedules-mapping.md` §6.4, §14 п. 24).

Тести зафіксовано до реалізації; потребують `TEST_DATABASE_URL`. Не змінювати й не пропускати.

Рішення координаторки (03.12): «Це та сама група» обʼєднує записи. В ефективному вході лишається одна група (id першого
запису) з усіма джерелами; її заняття — заняття обох записів, однакові практичні зводяться в одне. `KEEP_DISTINCT`
лишає два записи й може замінити попереднє `MERGE_SAME`.
"""

from test_api_confirmation_schedule import COURSE, confirm_group, group_of, map_math, schedule_of, session_with
from test_api_corrections_imported import CONFIRMED, stored_changes
from test_api_duplicate_resolution import decide, duplicate_issues, schedule_file
from test_api_mapping import MATH_STATISTICS, assert_error, discipline_id, revision
from test_api_replacement import put_replace
from test_parser_schedule_xlsx import row


def named(data: dict, name: str) -> list[dict]:
    return [g for g in data["groups"] if g["name"] == name]


def setup(new_session, *, identical: bool):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    if identical:
        # Той самий вміст другого файлу відхиляється як дубль файлу, тож додається ще одна група.
        second = schedule_of(
            row(course=COURSE, group="1", weeks="2-11"), row(course=COURSE, group="2", weeks="2-11", day="Середа")
        )
    else:
        second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    s = session_with(new_session, first, second)
    data = map_math(s)
    ids = [g["id"] for g in named(data, "1")]
    assert len(ids) == 2
    return s, ids


def labels(data: dict, ids: list[str]) -> list[str]:
    return [group_of(data, g)["displayName"] for g in ids]


def practical_of(data: dict, group: str) -> list[dict]:
    return [x for x in data["lessons"] if x["type"] == "PRACTICE" and group in x["groupIds"]]


def test_merge_leaves_one_group_with_the_sources_of_both_files(new_session):
    s, ids = setup(new_session, identical=False)
    files_before = {src["fileId"] for g in ids for src in group_of(s.input(), g)["provenance"]["sources"]}
    assert len(files_before) == 2

    assert decide(s, ids, "MERGE_SAME").status_code == 200

    merged = named(s.input(), "1")
    assert len(merged) == 1
    assert merged[0]["id"] in ids
    assert {src["fileId"] for src in merged[0]["provenance"]["sources"]} == files_before
    assert duplicate_issues(s.input()) == []


def test_merged_group_has_the_different_lessons_of_both_files(new_session):
    s, ids = setup(new_session, identical=False)

    assert decide(s, ids, "MERGE_SAME").status_code == 200

    data = s.input()
    merged = named(data, "1")[0]
    lessons = practical_of(data, merged["id"])
    assert sorted(x["day"] for x in lessons) == [1, 2]
    assert sorted(merged["lessonIds"]) == sorted(x["id"] for x in lessons)


def test_identical_lessons_of_both_files_become_one_lesson_with_two_sources(new_session):
    s, ids = setup(new_session, identical=True)
    assert len(practical_of(s.input(), ids[0])) + len(practical_of(s.input(), ids[1])) == 2

    assert decide(s, ids, "MERGE_SAME").status_code == 200

    data = s.input()
    merged = named(data, "1")[0]
    lessons = practical_of(data, merged["id"])
    assert len(lessons) == 1, "однакове заняття не дублюється й не конфліктує саме із собою"
    assert len({src["fileId"] for src in lessons[0]["provenance"]["sources"]}) == 2
    assert merged["lessonIds"] == [lessons[0]["id"]]


def test_merged_group_can_be_confirmed_and_the_absorbed_id_is_gone(new_session):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]
    absorbed = next(i for i in ids if i != canonical)

    assert confirm_group(s, canonical).status_code == 200
    assert group_of(s.input(), canonical)["status"] == "COMPLETE"
    assert_error(confirm_group(s, absorbed), 404, "RESOURCE_NOT_FOUND")


def test_decision_for_the_merged_group_resets_its_confirmation(new_session):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]
    assert confirm_group(s, canonical).status_code == 200

    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200

    data = s.input()
    assert len(named(data, "1")) == 2
    assert {g["status"] for g in named(data, "1")} == {"UNCHECKED_MISSING_DATA"}, "склад змінився: підтвердити заново"


def test_keep_distinct_after_merge_restores_two_records_with_their_own_lessons(new_session):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200

    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200

    data = s.input()
    assert {g["id"] for g in named(data, "1")} == set(ids)
    assert sorted(len(practical_of(data, g)) for g in ids) == [1, 1]
    assert duplicate_issues(data) == []


def test_rename_of_merged_group_renames_every_source_and_keeps_the_merge(new_session, db):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]

    r = s.patch(f"/groups/{canonical}", json={"name": "7"})

    assert r.status_code == 200, r.text
    data = s.input()
    assert named(data, "1") == []
    merged = named(data, "7")
    assert len(merged) == 1, "назви записів не розійшлися, обʼєднання не розпалося"
    assert len(merged[0]["provenance"]["sources"]) == 2
    assert duplicate_issues(data) == []


def test_delete_of_merged_group_removes_every_source_record(new_session, db):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]

    r = s.delete(f"/groups/{canonical}{CONFIRMED}")

    assert r.status_code == 200, r.text
    data = s.input()
    assert named(data, "1") == [], "жоден із записів не повернувся"
    assert practical_of(data, canonical) == []
    suppressed = {x["recordId"] for x in stored_changes(db, s)["suppressedRecords"] if x["recordType"] == "GROUP"}
    assert set(ids) <= suppressed


def test_manual_lesson_attached_to_an_absorbed_group_moves_to_the_merged_group(new_session):
    s, ids = setup(new_session, identical=False)
    math = discipline_id(s.input(), MATH_STATISTICS)
    body = {
        "type": "PRACTICE",
        "groupIds": [ids[1]],
        "day": 3,
        "startTime": "13:30",
        "endTime": "14:50",
        "weeks": [2, 3],
        "room": None,
        "teacher": None,
    }
    r = s.post(f"/disciplines/{math}/lessons", json=body)
    assert r.status_code == 201, r.text
    manual_id = r.json()["data"]["lessonId"]

    assert decide(s, ids, "MERGE_SAME").status_code == 200

    data = s.input()
    canonical = named(data, "1")[0]["id"]
    lesson = next(x for x in data["lessons"] if x["id"] == manual_id)
    assert lesson["groupIds"] == [canonical]


def test_replacing_a_file_of_the_merged_group_removes_the_decision_and_the_duplicate_returns(new_session, db):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    first = schedule_file(s, 0)

    r = put_replace(s, first, schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Середа")), accept=True)

    assert r.status_code == 200, r.text
    assert stored_changes(db, s)["duplicateDecisions"] == []
    data = map_math(s)  # курси замінюваного файлу — нові записи: зіставлення підтверджується заново
    assert len(named(data, "1")) == 2
    assert len(duplicate_issues(data)) == 2


def test_merge_changes_the_revision_once(new_session):
    s, ids = setup(new_session, identical=False)
    before = revision(s)

    assert decide(s, ids, "MERGE_SAME").status_code == 200

    assert revision(s) == before + 1


def manual_practice(s, group: str) -> str:
    math = discipline_id(s.input(), MATH_STATISTICS)
    body = {
        "type": "PRACTICE",
        "groupIds": [group],
        "day": 3,
        "startTime": "13:30",
        "endTime": "14:50",
        "weeks": [2, 3],
        "room": None,
        "teacher": None,
    }
    r = s.post(f"/disciplines/{math}/lessons", json=body)
    assert r.status_code == 201, r.text
    return r.json()["data"]["lessonId"]


def test_manual_lesson_over_a_merged_group_goes_to_both_groups_after_keep_distinct(new_session):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]
    manual_id = manual_practice(s, canonical)
    assert confirm_group(s, canonical).status_code == 200

    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200

    data = s.input()
    lesson = next(x for x in data["lessons"] if x["id"] == manual_id)
    assert sorted(lesson["groupIds"]) == sorted(ids), "студент не вказав, яка саме група: заняття в обох"
    assert {g["status"] for g in named(data, "1")} == {"UNCHECKED_MISSING_DATA"}, "підтвердити заново"
    assert all(manual_id in group_of(data, g)["lessonIds"] for g in ids)


def test_manual_lesson_stays_in_the_merged_group_while_it_is_merged(new_session):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]
    manual_id = manual_practice(s, canonical)

    data = s.input()

    assert next(x for x in data["lessons"] if x["id"] == manual_id)["groupIds"] == [canonical]


def test_rename_of_a_merged_group_survives_the_split_in_both_groups(new_session):
    s, ids = setup(new_session, identical=False)
    assert decide(s, ids, "MERGE_SAME").status_code == 200
    canonical = named(s.input(), "1")[0]["id"]
    assert s.patch(f"/groups/{canonical}", json={"name": "7"}).status_code == 200

    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200

    data = s.input()
    assert named(data, "1") == []
    assert [group_of(data, g)["name"] for g in ids] == ["7", "7"], "назва лишається в усіх колишніх записах"
    assert labels(data, ids) == ["7 (Розклад 1)", "7 (Розклад 2)"]
