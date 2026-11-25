"""Прогалини підтвердження групи в ефективному наборі (Епік 4, 4.3, #92; api.md §6 `PUT /groups/{id}/confirmation`;
04-schedules-mapping.md §6.4, §11; domain-model.md §3.4). Тести зафіксовано до реалізації. БД не потрібна.

Контракт, на який спираються тести (розширення `domain/effective.py`):

- `EffectiveInput.group_gaps: dict[str, list[str]]` — для кожної групи ефективного набору перелік причин, через які її
  не можна підтвердити; порожній перелік — прогалин немає. Прогалини не залежать від того, чи групу вже підтверджено;
- причини й порядок: `NO_LESSONS` (немає жодного заняття), `UNPLACED_LESSON` (хоча б одне її заняття `UNPLACED`),
  `UNRESOLVED_DUPLICATE` (можливий дубль групи між файлами), `UNRESOLVED_RECORD` (нерозв'язаний запис або заняття з
  невідомим членством, що могло б бути обов'язковим для групи);
- статус групи й прогалини узгоджені: `COMPLETE` ⇔ групу підтверджено й прогалин немає.

Накладка всередині групи прогалиною не є (`api.md` §6).
"""

import pytest
from test_domain_effective_schedule import (
    ALGEBRA,
    algebra_schedule,
    build,
    inp,
    lesson,
    mapping,
    no_weeks,
    schedule,
    two_files_with_group,
    unresolved,
)

ORDER = ["NO_LESSONS", "UNPLACED_LESSON", "UNRESOLVED_DUPLICATE", "UNRESOLVED_RECORD"]


def gaps(**kwargs):
    """Прогалини груп алгебри для `algebra_schedule` із зіставленням."""
    files = [inp(ALGEBRA), algebra_schedule(**kwargs)]
    return build(files, mappings=[mapping(ALGEBRA, "c1")]).group_gaps


def test_complete_data_gives_no_gaps_even_before_confirmation():
    assert gaps() == {"g1": [], "g2": []}


def test_gaps_do_not_depend_on_confirmation():
    files = [inp(ALGEBRA), algebra_schedule()]
    plain = build(files, mappings=[mapping(ALGEBRA, "c1")])
    confirmed = build(files, mappings=[mapping(ALGEBRA, "c1")], confirmedGroupIds=["g1"])

    assert confirmed.group_gaps == plain.group_gaps


def test_unknown_weeks_make_only_the_groups_of_that_lesson_incomplete():
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [no_weeks(lesson("p1", "c1", groups=("g1",))), lesson("p2", "c1", groups=("g2",))],
    )
    result = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])

    assert result.group_gaps == {"g1": ["UNPLACED_LESSON"], "g2": []}


def test_unplaced_lecture_makes_every_group_of_the_discipline_incomplete():
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [
            lesson("lec", "c1", "LECTURE", day=None),
            lesson("p1", "c1", groups=("g1",)),
            lesson("p2", "c1", groups=("g2",)),
        ],
    )
    result = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])

    assert result.group_gaps == {"g1": ["UNPLACED_LESSON"], "g2": ["UNPLACED_LESSON"]}


def test_possible_duplicate_group_is_a_gap_with_its_reasons_in_contract_order():
    files = [inp(ALGEBRA), *two_files_with_group()]
    result = build(files, mappings=[mapping(ALGEBRA, "c1", "c2")])

    both = ["UNPLACED_LESSON", "UNRESOLVED_DUPLICATE"]
    assert result.group_gaps == {"g1": both, "g2": both}


def test_unresolved_record_of_mapped_course_blocks_all_groups_of_the_discipline():
    result = gaps(unresolved=[unresolved("u1", "c1", "UNSUPPORTED_LESSON_MODEL")])

    assert result == {"g1": ["UNRESOLVED_RECORD"], "g2": ["UNRESOLVED_RECORD"]}


def test_record_without_course_blocks_groups_of_mapped_disciplines_of_its_file_only():
    first = algebra_schedule(unresolved=[unresolved("u1", None)])
    second = schedule("f2", {"c2": "Геометрія"}, {"h1": ("c2", "1")}, [lesson("q1", "c2", groups=("h1",))])
    result = build(
        [inp(ALGEBRA, "Геометрія"), first, second],
        mappings=[mapping(ALGEBRA, "c1"), mapping("Геометрія", "c2")],
    )

    assert result.group_gaps == {"g1": ["UNRESOLVED_RECORD"], "g2": ["UNRESOLVED_RECORD"], "h1": []}


def test_lesson_of_unknown_type_has_unknown_membership_and_is_a_gap():
    unknown = {**lesson("x", "c1", groups=("g1",)), "type": None}
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1"), "g2": ("c1", "2")},
        [unknown, lesson("p1", "c1", groups=("g1",)), lesson("p2", "c1", groups=("g2",))],
    )
    result = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])

    assert "UNRESOLVED_RECORD" in result.group_gaps["g1"] and "UNRESOLVED_RECORD" in result.group_gaps["g2"]


def test_overlap_inside_a_group_is_not_a_gap():
    data = schedule(
        "f1",
        {"c1": ALGEBRA},
        {"g1": ("c1", "1")},
        [lesson("p1a", "c1", groups=("g1",), day=2), lesson("p1b", "c1", groups=("g1",), day=2)],
    )
    result = build([inp(ALGEBRA), data], mappings=[mapping(ALGEBRA, "c1")])

    assert result.group_gaps == {"g1": []}


def test_manual_group_without_lessons_has_no_lessons_reason():
    result = build(
        [inp(ALGEBRA)],
        manualGroups=[{"id": "m1", "disciplineId": f"d:{ALGEBRA}", "name": "М1"}],
    )

    assert result.group_gaps == {"m1": ["NO_LESSONS"]}


def test_manual_group_with_manual_lesson_has_no_gaps():
    result = build(
        [inp(ALGEBRA)],
        manualGroups=[{"id": "m1", "disciplineId": f"d:{ALGEBRA}", "name": "М1"}],
        manualLessons=[
            {
                "id": "ml1",
                "disciplineId": f"d:{ALGEBRA}",
                "type": "PRACTICE",
                "groupIds": ["m1"],
                "day": 3,
                "startTime": "13:30",
                "endTime": "14:50",
                "weeks": [1, 2, 3],
                "room": None,
                "teacher": None,
            }
        ],
    )

    assert result.group_gaps == {"m1": []}


def test_every_group_has_an_entry():
    files = [inp(ALGEBRA), algebra_schedule()]
    result = build(files, mappings=[mapping(ALGEBRA, "c1")])

    assert set(result.group_gaps) == {g.id for g in result.groups}


@pytest.mark.parametrize(
    "variant",
    ["complete", "unknown_weeks", "duplicate", "unresolved"],
)
def test_status_is_complete_only_for_confirmed_groups_without_gaps(variant):
    if variant == "complete":
        files, mappings = [inp(ALGEBRA), algebra_schedule()], [mapping(ALGEBRA, "c1")]
    elif variant == "unknown_weeks":
        data = schedule(
            "f1", {"c1": ALGEBRA}, {"g1": ("c1", "1")}, [no_weeks(lesson("p1", "c1", groups=("g1",)))]
        )
        files, mappings = [inp(ALGEBRA), data], [mapping(ALGEBRA, "c1")]
    elif variant == "duplicate":
        files, mappings = [inp(ALGEBRA), *two_files_with_group()], [mapping(ALGEBRA, "c1", "c2")]
    else:
        files = [inp(ALGEBRA), algebra_schedule(unresolved=[unresolved("u1", "c1", "UNSUPPORTED_LESSON_MODEL")])]
        mappings = [mapping(ALGEBRA, "c1")]
    unconfirmed = build(files, mappings=mappings)
    confirmed = build(files, mappings=mappings, confirmedGroupIds=[g.id for g in unconfirmed.groups])

    for group in unconfirmed.groups:
        assert group.status == "UNCHECKED_MISSING_DATA", "без підтвердження група не COMPLETE"
    for group in confirmed.groups:
        expected = "COMPLETE" if not confirmed.group_gaps[group.id] else "UNCHECKED_MISSING_DATA"
        assert group.status == expected, (variant, group.id)


def test_reasons_follow_the_documented_order():
    files = [inp(ALGEBRA), *two_files_with_group()]
    result = build(files, mappings=[mapping(ALGEBRA, "c1", "c2")])

    for reasons in result.group_gaps.values():
        assert reasons == sorted(reasons, key=ORDER.index)
