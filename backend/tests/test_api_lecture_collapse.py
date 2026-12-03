"""Однакові спільні лекції з різних розкладів зливаються (Епік 4, §14 п. 24; #198; data-model.md §6.3.1, §8).

Тести зафіксовано до реалізації; потребують `TEST_DATABASE_URL`. Не змінювати й не пропускати.

Лекція з двох файлів, що збігається за всіма полями (день, час, тижні, аудиторія, викладач), — одна лекція з
джерелами обох файлів для всіх груп дисципліни; будь-яка відмінність лишає обидві. Правка й видалення зведеної
лекції діють на обидва записи, заміна файлу повертає лекцію до одного джерела.
"""

from test_api_confirmation_schedule import COURSE, map_math, schedule_of, session_with
from test_api_corrections_imported import CONFIRMED, stored_changes
from test_api_duplicate_resolution import schedule_file
from test_api_mapping import MATH_STATISTICS
from test_api_replacement import put_replace
from test_parser_schedule_xlsx import row

OTHER_TEACHER = f"{MATH_STATISTICS}, Іваненко П.Р."


def lecture_row(course: str = COURSE, **kwargs):
    return row(course=course, group="лекція", day=kwargs.pop("day", "П'ятниця"), **kwargs)


def setup(new_session, second_lecture=None):
    """Два розклади: у першому лекція й група 1, у другому лекція (за замовчуванням така сама) й група 2."""
    first = schedule_of(lecture_row(weeks="2-11"), row(course=COURSE, group="1", weeks="2-11"))
    second = schedule_of(
        second_lecture or lecture_row(weeks="2-11"), row(course=COURSE, group="2", weeks="2-11", day="Середа")
    )
    s = session_with(new_session, first, second)
    return s, map_math(s)


def lectures(data: dict) -> list[dict]:
    return [x for x in data["lessons"] if x["type"] == "LECTURE"]


def test_identical_lectures_of_two_files_become_one_lecture_for_all_groups(new_session):
    _, data = setup(new_session)

    [merged] = lectures(data)

    assert len({src["fileId"] for src in merged["provenance"]["sources"]}) == 2
    assert sorted(merged["groupIds"]) == sorted(g["id"] for g in data["groups"])


def test_any_difference_keeps_both_lectures(new_session):
    differing = (
        lecture_row(weeks="2-11", room="2-202"),
        lecture_row(weeks="2-9"),
        lecture_row(weeks="2-11", day="Четвер"),
        lecture_row(OTHER_TEACHER, weeks="2-11"),
    )
    for second in differing:
        _, data = setup(new_session, second)

        assert len(lectures(data)) == 2


def test_editing_a_merged_lecture_changes_both_records_and_keeps_one_lecture(new_session):
    s, data = setup(new_session)
    [merged] = lectures(data)

    r = s.patch(f"/lessons/{merged['id']}", json={"weeks": [2, 3, 4]})

    assert r.status_code == 200, r.text
    [after] = lectures(s.input())
    assert after["weeks"] == [2, 3, 4]
    assert len({src["fileId"] for src in after["provenance"]["sources"]}) == 2


def test_deleting_a_merged_lecture_removes_every_source_record(new_session, db):
    s, data = setup(new_session)
    [merged] = lectures(data)
    record_ids = {src["sourceRecordId"] for src in merged["provenance"]["sources"]}
    assert len(record_ids) == 2

    r = s.delete(f"/lessons/{merged['id']}{CONFIRMED}")

    assert r.status_code == 200, r.text
    assert lectures(s.input()) == []
    suppressed = {x["recordId"] for x in stored_changes(db, s)["suppressedRecords"] if x["recordType"] == "LESSON"}
    assert record_ids <= suppressed


def test_replacing_a_file_returns_the_lecture_to_one_source(new_session):
    s, data = setup(new_session)
    assert len(lectures(data)[0]["provenance"]["sources"]) == 2
    first = schedule_file(s, 0)

    r = put_replace(s, first, schedule_of(row(course=COURSE, group="3", weeks="2-11", day="Четвер")), accept=True)

    assert r.status_code == 200, r.text
    [remaining] = lectures(map_math(s))
    assert len(remaining["provenance"]["sources"]) == 1
