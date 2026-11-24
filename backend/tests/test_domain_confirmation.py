"""Чиста функція переліків `POST /input/confirm` (Епік 2 §6.3, §11 «Domain»; domain-model.md §3.5, §4). БД не потрібна.

Контракт функції, на який спираються тести (ім'я зафіксовано разом із тестами, Епік 2 §9):

    plan_list_summary(effective: EffectiveInput) -> PlanListSummary

`PlanListSummary` має списки `included_discipline_ids`, `unaccounted_discipline_ids`, `unchecked_group_ids` у порядку
`effective.disciplines` і `effective.groups`. Функція чиста: вхід не змінюється. Її повторно використовує Епік 3 для
`VERIFIED_SUBSET`.
"""

import copy

from app.domain.effective import Discipline, EffectiveInput, Group, plan_list_summary


def discipline(discipline_id: str, status: str, *, complete: bool = False) -> Discipline:
    return Discipline(
        id=discipline_id,
        name=f"Дисципліна {discipline_id}",
        type="MANDATORY",
        semester="AUTUMN",
        sources=[],
        added_manually=True,
        edited_fields=[],
        status=status,
        data_complete=complete,
    )


def group(group_id: str, discipline_id: str, status: str) -> Group:
    return Group(
        id=group_id,
        discipline_id=discipline_id,
        name=group_id,
        added_manually=True,
        lesson_ids=["lesson"] if status == "COMPLETE" else [],
        status=status,
    )


def effective(disciplines: list[Discipline], groups: list[Group]) -> EffectiveInput:
    return EffectiveInput(
        disciplines=disciplines, groups=groups, lessons=[], issues=[], readiness="PARTIAL", effective_week_count=15
    )


def test_discipline_with_a_complete_group_is_included():
    data = effective([discipline("d1", "CONFIRMED", complete=True)], [group("g1", "d1", "COMPLETE")])
    summary = plan_list_summary(data)
    assert summary.included_discipline_ids == ["d1"]
    assert summary.unaccounted_discipline_ids == []
    assert summary.unchecked_group_ids == []


def test_discipline_with_only_unchecked_group_is_unaccounted_and_group_is_listed():
    data = effective([discipline("d1", "CONFIRMED")], [group("g1", "d1", "UNCHECKED_MISSING_DATA")])
    summary = plan_list_summary(data)
    assert summary.included_discipline_ids == []
    assert summary.unaccounted_discipline_ids == ["d1"]
    assert summary.unchecked_group_ids == ["g1"]


def test_discipline_without_any_data_is_unaccounted():
    summary = plan_list_summary(effective([discipline("d1", "NOT_FOUND_IN_SCHEDULE")], []))
    assert summary.included_discipline_ids == []
    assert summary.unaccounted_discipline_ids == ["d1"]
    assert summary.unchecked_group_ids == []


def test_no_scheduled_classes_discipline_is_included_and_its_groups_are_not_unchecked():
    """Рішення Т1, 22.11 (§14.4): групи дисципліни NO_SCHEDULED_CLASSES не потрапляють до uncheckedGroupIds."""
    data = effective(
        [discipline("d1", "NO_SCHEDULED_CLASSES", complete=True)], [group("g1", "d1", "UNCHECKED_MISSING_DATA")]
    )
    summary = plan_list_summary(data)
    assert summary.included_discipline_ids == ["d1"]
    assert summary.unaccounted_discipline_ids == []
    assert summary.unchecked_group_ids == []


def test_mixed_discipline_is_included_but_its_unchecked_group_stays_listed():
    data = effective(
        [discipline("d1", "CONFIRMED")],
        [group("g1", "d1", "COMPLETE"), group("g2", "d1", "UNCHECKED_MISSING_DATA")],
    )
    summary = plan_list_summary(data)
    assert summary.included_discipline_ids == ["d1"]
    assert summary.unaccounted_discipline_ids == []
    assert summary.unchecked_group_ids == ["g2"]


def test_lists_keep_input_order_and_partition_the_disciplines():
    data = effective(
        [
            discipline("d3", "CONFIRMED", complete=True),
            discipline("d1", "NOT_FOUND_IN_SCHEDULE"),
            discipline("d2", "NO_SCHEDULED_CLASSES", complete=True),
            discipline("d4", "CONFIRMED"),
        ],
        [
            group("g4", "d4", "UNCHECKED_MISSING_DATA"),
            group("g3", "d3", "COMPLETE"),
            group("g2", "d2", "UNCHECKED_MISSING_DATA"),
        ],
    )
    summary = plan_list_summary(data)
    assert summary.included_discipline_ids == ["d3", "d2"]
    assert summary.unaccounted_discipline_ids == ["d1", "d4"]
    assert summary.unchecked_group_ids == ["g4"]
    everything = summary.included_discipline_ids + summary.unaccounted_discipline_ids
    assert sorted(everything) == ["d1", "d2", "d3", "d4"], "кожна дисципліна семестру — в одному з двох переліків"


def test_empty_input_gives_empty_lists():
    summary = plan_list_summary(effective([], []))
    assert (summary.included_discipline_ids, summary.unaccounted_discipline_ids, summary.unchecked_group_ids) == (
        [],
        [],
        [],
    )


def test_function_is_pure_and_deterministic():
    data = effective(
        [discipline("d1", "CONFIRMED", complete=True), discipline("d2", "NOT_FOUND_IN_SCHEDULE")],
        [group("g1", "d1", "COMPLETE")],
    )
    before = copy.deepcopy(data)
    first = plan_list_summary(data)
    second = plan_list_summary(data)
    assert data == before
    assert first == second
