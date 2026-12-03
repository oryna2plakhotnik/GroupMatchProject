"""`GroupDTO.displayName`: помітка груп з однаковою назвою (Епік 4, 4.6; #198; api.md `GroupDTO`).

Тести зафіксовано до реалізації; потребують `TEST_DATABASE_URL`. Не змінювати й не пропускати.

`name` лишається назвою з файлу («1»), `displayName` відрізняє групи: «1 (Розклад 1)» / «1 (Розклад 2)». Помітка
обчислюється за поточним станом і не зберігається: після `MERGE_SAME` чи перейменування вона зникає.
"""

from test_api_confirmation_schedule import COURSE, group_of, map_math, schedule_of, session_with
from test_api_duplicate_resolution import decide
from test_parser_schedule_xlsx import row


def setup(new_session):
    first = schedule_of(row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(row(course=COURSE, group="1", weeks="2-11", day="Вівторок", room="2-202"))
    s = session_with(new_session, first, second)
    data = map_math(s)
    ids = [g["id"] for g in data["groups"] if g["name"] == "1"]
    assert len(ids) == 2
    return s, ids


def labels(data: dict, ids: list[str]) -> list[str]:
    return [group_of(data, g)["displayName"] for g in ids]


def test_every_group_has_a_display_name_equal_to_the_name_when_unique(new_session):
    s = session_with(new_session, schedule_of(row(course=COURSE, group="1", weeks="2-11")))
    data = map_math(s)

    assert data["groups"]
    assert all(g["displayName"] == g["name"] for g in data["groups"])


def test_groups_with_the_same_name_are_told_apart_before_and_after_keep_distinct(new_session):
    s, ids = setup(new_session)

    assert labels(s.input(), ids) == ["1 (Розклад 1)", "1 (Розклад 2)"]

    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200

    data = s.input()
    assert labels(data, ids) == ["1 (Розклад 1)", "1 (Розклад 2)"]
    assert [group_of(data, g)["name"] for g in ids] == ["1", "1"], "назва групи з файлу не змінюється"


def test_merging_removes_the_marker(new_session):
    s, ids = setup(new_session)
    assert decide(s, ids, "MERGE_SAME").status_code == 200

    [merged] = [g for g in s.input()["groups"] if g["name"] == "1"]

    assert merged["displayName"] == "1"


def test_renaming_one_of_the_groups_removes_the_marker_from_both(new_session):
    s, ids = setup(new_session)
    assert decide(s, ids, "KEEP_DISTINCT").status_code == 200

    assert s.patch(f"/groups/{ids[1]}", json={"name": "7"}).status_code == 200

    data = s.input()
    assert labels(data, ids) == ["1", "7"]
