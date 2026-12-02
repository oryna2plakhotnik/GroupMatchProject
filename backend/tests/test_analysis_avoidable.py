"""Перетин, якого можна уникнути вибором групи: `isInevitable = false` (domain-model.md §9; api.md §8).

Є спільне рішення (F ≠ ∅): `false`, коли існує конкретна повна СУМІСНА комбінація (по одній COMPLETE-групі кожної
врахованої дисципліни), що не містить цієї пари. Локальної ознаки «заняття не обов'язкове для кожної групи» недостатньо:
інша група може конфліктувати з рештою вибору (тести `NO_COMPATIBLE_ALTERNATIVE*`).

Немає спільного рішення (F = ∅): `false` за локальним правилом П-1, коли інша повна група дисципліни, яка не містить
одного із занять пари, локально допустима (не створює накладок для своєї дисципліни). Пояснення це зазначає й не
стверджує сумісності всього розкладу. `proofScope` — `FULL_PLAN` за FULL і `VERIFIED_SUBSET` за PARTIAL; пояснення
за PARTIAL має застереження «лише для перевіреної частини». БД не потрібна.
"""

import pytest
from analysis_examples import (
    ALTERNATIVES,
    D1_CHANGED,
    D3_1,
    D3_2,
    D5_1,
    PARTIAL_NO_SOLUTION,
    all_selections,
    build,
    compatible_selections,
    lecture,
    lessons_by_id,
    practice,
    selection_conflicts,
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

# Немає спільного рішення: В1 і лекція Б (пн) перетинаються неминуче. А1 (пн) перетинає В1 і лекцію Б, але А2 (ср)
# вільна з усіма: вибір А2 усуває обидва перетини А1, і для дисципліни А ця група локально допустима (П-1).
LOCAL_AVOIDABLE = build(
    "Без рішення: перетин усувається вибором вільної групи А2",
    [
        practice("В1", "Пн", "13:30", "14:50"),
        lecture("Б", "Пн", "13:30", "14:50"),
        practice("Б1", "Чт", "08:30", "09:50"),
        practice("А1", "Пн", "13:30", "14:50"),
        practice("А2", "Ср", "13:30", "14:50"),
    ],
)

LOCAL_AVOIDABLE_PARTIAL = build(
    "Без рішення й часткові дані: перетин усувається вибором вільної групи А2",
    [
        practice("В1", "Пн", "13:30", "14:50"),
        lecture("Б", "Пн", "13:30", "14:50"),
        practice("Б1", "Чт", "08:30", "09:50"),
        practice("А1", "Пн", "13:30", "14:50"),
        practice("А2", "Ср", "13:30", "14:50"),
        practice("Z1", "Чт", "15:00", "16:20", None),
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


@pytest.mark.parametrize(
    "example",
    [AVOIDABLE, AVOIDABLE_PARTIAL, D1_CHANGED, D3_1, LOCAL_AVOIDABLE, LOCAL_AVOIDABLE_PARTIAL],
    ids=lambda e: e.name,
)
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
    LOCAL_AVOIDABLE,
    LOCAL_AVOIDABLE_PARTIAL,
]


def has_clean_alternative(snapshot, pair_ids):
    """Незалежна перевірка перебором (П-1): є повний вибір без однієї з пари, де група дисципліни виключеного заняття
    не має жодної накладки з рештою вибору. Накладки між іншими дисциплінами допускаються."""
    lessons = lessons_by_id(snapshot)
    for selection in all_selections(snapshot):
        groups = list(selection.values())
        present = selection_lesson_ids(snapshot, groups)
        conflicting = {i for pair_conflict in selection_conflicts(snapshot, groups) for i in pair_conflict}
        for excluded in pair_ids - present:
            group = next(g for g in snapshot.groups if g.id == selection[lessons[excluded].discipline_id])
            if not set(group.lesson_ids) & conflicting:
                return True
    return False


@pytest.mark.parametrize("example", ALL_AVOIDABLE_CASES, ids=lambda e: e.name)
def test_false_is_backed_by_a_concrete_combination_without_the_pair(example):
    # Незалежна перевірка перебором. Є спільне рішення — повна СУМІСНА комбінація без пари; немає — П-1: чиста
    # альтернативна група, вибір якої усуває пару.
    result = run(example)
    witnesses = compatible_selections(example.snapshot)
    for overlap in result.calendar_overlaps:
        if overlap.is_inevitable is not False:
            continue
        pair_ids = set(overlap.lesson_ids)
        if result.outcome == "COMPATIBLE_SELECTION_FOUND":
            assert any(
                not pair_ids <= selection_lesson_ids(example.snapshot, list(w.values())) for w in witnesses
            ), "false без перевіреної сумісної комбінації"
        else:
            assert has_clean_alternative(example.snapshot, pair_ids), "false без локально допустимої альтернативи"


def test_without_a_compatible_solution_a_pair_avoided_by_a_clean_group_is_false():
    result = run(LOCAL_AVOIDABLE)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION" and result.coverage == "FULL"
    overlaps = overlaps_by_pair(result)
    inevitable = overlaps[pair(LOCAL_AVOIDABLE, "В1", "Лекція Б")]
    assert inevitable.is_inevitable is True and inevitable.proof_scope == "FULL_PLAN"
    for labels in (("А1", "В1"), ("А1", "Лекція Б")):
        avoidable = overlaps[pair(LOCAL_AVOIDABLE, *labels)]
        assert avoidable.is_inevitable is False and avoidable.proof_scope == "FULL_PLAN", labels


def test_local_false_is_labelled_p1_and_does_not_claim_whole_schedule_compatibility():
    overlaps = overlaps_by_pair(run(LOCAL_AVOIDABLE))
    avoidable = overlaps[pair(LOCAL_AVOIDABLE, "А1", "В1")]
    assert "П-1" in avoidable.explanation
    assert "не гарантує" in avoidable.explanation
    # Глобальне «можна уникнути» (є спільне рішення) П-1 не згадує.
    assert "П-1" not in next(iter(run(AVOIDABLE).calendar_overlaps)).explanation


def test_local_false_for_partial_data_is_verified_subset_and_inevitable_is_never_true():
    result = run(LOCAL_AVOIDABLE_PARTIAL)
    assert result.outcome == "NO_COMPATIBLE_SOLUTION" and result.coverage == "PARTIAL"
    overlaps = overlaps_by_pair(result)
    avoidable = overlaps[pair(LOCAL_AVOIDABLE_PARTIAL, "А1", "В1")]
    assert avoidable.is_inevitable is False and avoidable.proof_scope == "VERIFIED_SUBSET"
    assert "лише для перевіреної частини" in avoidable.explanation.lower() and "П-1" in avoidable.explanation
    assert all(o.is_inevitable is not True for o in result.calendar_overlaps)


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
