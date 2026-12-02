"""Перетин, якого можна уникнути вибором групи: `isInevitable = false` (domain-model.md §9; api.md §8).

Правило: обидва заняття пари в області перевірки й існує конкретна повна СУМІСНА комбінація (по одній COMPLETE-групі
кожної врахованої дисципліни), яка не містить цієї пари. Локальної ознаки «заняття не обов'язкове для кожної групи»
недостатньо: інша група може конфліктувати з рештою вибору (тести `NO_COMPATIBLE_ALTERNATIVE*`). Без спільного
рішення `false` не встановлюється. `proofScope` — `FULL_PLAN` за FULL і `VERIFIED_SUBSET` за PARTIAL; пояснення за
PARTIAL має застереження «лише для перевіреної частини». БД не потрібна.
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
    compatible_selections,
    lecture,
    practice,
    selection_lesson_ids,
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


# А1–Б1 (пн) і А2–В1 (вт) перетинаються. Б1 і В1 єдині в своїх дисциплінах, тож будь-який вибір містить Б1 і В1:
# А1 конфліктує з Б1, А2 — з В1. Сумісної комбінації немає, отже «без А1–Б1» теж немає перевіреної комбінації.
NO_COMPATIBLE_ALTERNATIVE = build(
    "Інша група А є, але вона конфліктує з іншою дисципліною",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Пн", "09:00", "10:20"),
        practice("В1", "Вт", "09:00", "10:20"),
    ],
)

NO_COMPATIBLE_ALTERNATIVE_PARTIAL = build(
    "Те саме за часткових даних",
    [
        practice("А1", "Пн", "08:30", "09:50"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Пн", "09:00", "10:20"),
        practice("В1", "Вт", "09:00", "10:20"),
        practice("Z1", "Чт", "08:30", "09:50", None),
    ],
    scope="VERIFIED_SUBSET",
    unchecked=("Z1",),
)

# Два заняття однієї дисципліни: лекція А (пн) перетинає практичне А1 — внутрішня накладка групи А1.
# А2 — інша повна група; чи є з нею сумісна комбінація, залежить від Б1.
SAME_DISCIPLINE_WITH_ALTERNATIVE = build(
    "Внутрішня накладка А1, А2 сумісна з Б1",
    [
        lecture("А", "Пн", "08:30", "09:50"),
        practice("А1", "Пн", "09:00", "10:20"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Ср", "08:30", "09:50"),
    ],
)

SAME_DISCIPLINE_NO_ALTERNATIVE = build(
    "Внутрішня накладка А1, А2 конфліктує з Б1",
    [
        lecture("А", "Пн", "08:30", "09:50"),
        practice("А1", "Пн", "09:00", "10:20"),
        practice("А2", "Вт", "08:30", "09:50"),
        practice("Б1", "Вт", "09:00", "10:20"),
    ],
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


def test_alternative_group_that_conflicts_with_another_discipline_does_not_make_pair_avoidable():
    # Було б false: Б1 в кожному виборі, А1 — ні. Але вибір А2 дає конфлікт А2–В1, перевіреної комбінації немає.
    result = run(NO_COMPATIBLE_ALTERNATIVE)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    overlap = overlaps_by_pair(result)[pair(NO_COMPATIBLE_ALTERNATIVE, "А1", "Б1")]
    assert overlap.is_inevitable is None and overlap.proof_scope is None
    assert all(o.is_inevitable is not False for o in result.calendar_overlaps)


def test_partial_data_without_a_compatible_alternative_never_sets_false():
    result = run(NO_COMPATIBLE_ALTERNATIVE_PARTIAL)
    assert result.coverage == "PARTIAL"
    assert result.calendar_overlaps
    assert all(o.is_inevitable is None and o.proof_scope is None for o in result.calendar_overlaps)


def test_two_lessons_of_one_discipline_are_avoidable_only_with_a_compatible_alternative_group():
    avoidable = overlaps_by_pair(run(SAME_DISCIPLINE_WITH_ALTERNATIVE))[
        pair(SAME_DISCIPLINE_WITH_ALTERNATIVE, "Лекція А", "А1")
    ]
    assert avoidable.kind == "INTERNAL_GROUP"
    assert avoidable.is_inevitable is False and avoidable.proof_scope == "FULL_PLAN"

    result = run(SAME_DISCIPLINE_NO_ALTERNATIVE)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION"
    stuck = overlaps_by_pair(result)[pair(SAME_DISCIPLINE_NO_ALTERNATIVE, "Лекція А", "А1")]
    assert stuck.kind == "INTERNAL_GROUP"
    assert stuck.is_inevitable is None and stuck.proof_scope is None


ALL_AVOIDABLE_CASES = [
    AVOIDABLE,
    AVOIDABLE_PARTIAL,
    D1_CHANGED,
    D3_1,
    D3_2,
    D5_1,
    NO_COMPATIBLE_ALTERNATIVE,
    NO_COMPATIBLE_ALTERNATIVE_PARTIAL,
    SAME_DISCIPLINE_WITH_ALTERNATIVE,
    SAME_DISCIPLINE_NO_ALTERNATIVE,
    PARTIAL_NO_SOLUTION,
]


@pytest.mark.parametrize("example", ALL_AVOIDABLE_CASES, ids=lambda e: e.name)
def test_false_is_backed_by_a_concrete_compatible_combination_without_the_pair(example):
    # Незалежна перевірка перебором: для кожного false існує повна СУМІСНА комбінація, що не містить обох занять.
    result = run(example)
    witnesses = compatible_selections(example.snapshot)
    for overlap in result.calendar_overlaps:
        if overlap.is_inevitable is False:
            pair_ids = set(overlap.lesson_ids)
            assert any(
                not pair_ids <= selection_lesson_ids(example.snapshot, list(w.values())) for w in witnesses
            ), "false без перевіреної сумісної комбінації"
            assert result.outcome == "COMPATIBLE_SELECTION_FOUND"


def test_partial_explanation_says_it_holds_only_for_the_verified_part():
    overlap = next(iter(run(AVOIDABLE_PARTIAL).calendar_overlaps))
    assert overlap.is_inevitable is False and overlap.proof_scope == "VERIFIED_SUBSET"
    assert "лише для перевіреної частини" in overlap.explanation.lower()


def test_full_explanation_has_no_verified_part_caveat():
    overlap = next(iter(run(AVOIDABLE).calendar_overlaps))
    assert overlap.is_inevitable is False and overlap.proof_scope == "FULL_PLAN"
    assert "перевіреної частини" not in overlap.explanation


def test_internal_group_explanation_says_a_different_group_avoids_it():
    # Без уточнення «можна уникнути» читається як «накладки немає»: насправді її уникають вибором іншої групи.
    overlap = overlaps_by_pair(run(SAME_DISCIPLINE_WITH_ALTERNATIVE))[
        pair(SAME_DISCIPLINE_WITH_ALTERNATIVE, "Лекція А", "А1")
    ]
    assert overlap.kind == "INTERNAL_GROUP" and overlap.is_inevitable is False
    assert "іншої групи цієї дисципліни" in overlap.explanation
