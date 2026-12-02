"""Перетин, якого можна уникнути вибором групи: `isInevitable = false` (domain-model.md §9; api.md §8).

Правило: обидва заняття пари в області перевірки, а хоча б одне не обов'язкове для кожної COMPLETE-групи своєї
дисципліни — тоді вибір іншої повної групи дає перевірену повну комбінацію без цієї пари. `proofScope` — `FULL_PLAN`
за FULL і `VERIFIED_SUBSET` за PARTIAL. БД не потрібна.
"""

import pytest
from analysis_examples import (
    ALTERNATIVES,
    D1_CHANGED,
    D3_1,
    D3_2,
    D5_1,
    PARTIAL_NO_SOLUTION,
    build,
    practice,
)
from analysis_invariants import check_inevitability_rules_and_proofs, run


def overlaps_by_pair(result):
    return {frozenset(o.lesson_ids): o for o in result.calendar_overlaps}


def pair(example, *labels):
    return frozenset(example.lesson(label) for label in labels)


# Дві дисципліни по дві групи; А1–Б1 (пн) і А2–Б2 (вт) перетинаються, але А1+Б2 і А2+Б1 — сумісні.
AVOIDABLE = build(
    "Перетин, якого можна уникнути",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Пн", "09:00", "10:20"),
        practice("Б2", "Вт", "09:00", "10:20"),
    ],
)

# Те саме за часткових даних: Z1 неповна (неперевірена), тож покриття PARTIAL.
AVOIDABLE_PARTIAL = build(
    "Перетин, якого можна уникнути (часткові дані)",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Пн", "09:00", "10:20"),
        practice("Б2", "Вт", "09:00", "10:20"),
        practice("Z1", "Чт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)


@pytest.mark.parametrize("example", [AVOIDABLE, D1_CHANGED], ids=lambda e: e.name)
def test_pair_with_an_alternative_group_is_avoidable_for_full_data(example):
    result = run(example)
    assert result.coverage == "FULL"
    found = [o for o in result.calendar_overlaps if o.is_inevitable is False]
    assert found, "є перетин, якого можна уникнути"
    assert all(o.proof_scope == "FULL_PLAN" for o in found)


def test_d1_changed_b2_with_lecture_is_avoidable_via_b1():
    overlap = overlaps_by_pair(run(D1_CHANGED))[pair(D1_CHANGED, "Б2", "Лекція А")]
    assert overlap.is_inevitable is False and overlap.proof_scope == "FULL_PLAN"


def test_partial_data_marks_avoidable_pairs_false_with_verified_subset_and_never_true():
    result = run(AVOIDABLE_PARTIAL)
    assert result.coverage == "PARTIAL"
    overlaps = result.calendar_overlaps
    assert overlaps
    assert all(o.is_inevitable is False and o.proof_scope == "VERIFIED_SUBSET" for o in overlaps)


@pytest.mark.parametrize("example", [D3_1, D3_2, D5_1], ids=lambda e: e.name)
def test_inevitable_pairs_stay_inevitable(example):
    result = run(example)
    assert any(o.is_inevitable is True and o.proof_scope == "FULL_PLAN" for o in result.calendar_overlaps)


def test_pair_of_mandatory_lessons_is_not_avoidable_without_full_proof():
    # За PARTIAL обидва заняття обов'язкові: «неминучий» не встановлюється, але й «можна уникнути» не доведено.
    result = run(PARTIAL_NO_SOLUTION)
    overlap = overlaps_by_pair(result)[pair(PARTIAL_NO_SOLUTION, "X1", "Y1")]
    assert overlap.is_inevitable is None and overlap.proof_scope is None


def test_alternative_groups_of_one_discipline_stay_unset():
    result = run(ALTERNATIVES)
    alternatives = [o for o in result.calendar_overlaps if o.kind == "ALTERNATIVE_GROUPS"]
    assert alternatives
    assert all(o.is_inevitable is None and o.proof_scope is None for o in alternatives)


@pytest.mark.parametrize("example", [AVOIDABLE, AVOIDABLE_PARTIAL, D1_CHANGED, D3_1], ids=lambda e: e.name)
def test_invariants_hold(example):
    check_inevitability_rules_and_proofs(example, run(example))
