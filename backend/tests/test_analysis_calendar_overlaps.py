"""Огляд перетинів усіх занять каталогу — `calendarOverlaps` (Епік 3, частина 3.3; domain-model.md §5.3–§5.4).

БД не потрібна. Тестується окрема чиста функція `calendar_overlaps(snapshot, deadline)` з
`app/domain/analysis/calendar_overlaps.py` (§6.3, §9), без `analyze()`, тому файл зеленіє після 3.3
незалежно від 3.4 і 3.5.
Сигнатура фіксується цим файлом (рішення Т1, 23.11): повертає пару `(перетини, overlapOverviewComplete)`.

Поза цим файлом: `isInevitable`/`proofScope` пар `CROSS_DISCIPLINE` і `INTERNAL_GROUP` (3.5), зібраний `analyze()` (див.
`test_analysis_integration.py`). Для `ALTERNATIVE_GROUPS` значення `null`/`null` визначає саме 3.3.
Очікування — з requirements.md §6, предикат — наївна перевірка з `analysis_examples.py`. Після фіксації не змінюється.
"""

import random

import pytest
from analysis_examples import (
    ALL_EXAMPLES,
    ALTERNATIVES,
    D1,
    D1_CHANGED,
    D2_1,
    D2_2,
    D3_1,
    D3_2,
    D4_AFTER,
    D4_BEFORE,
    D5,
    D5_1,
    D5_2,
    D5_3,
    INTERNAL,
    PARTIAL_NO_SOLUTION,
    Example,
    ExpiredNow,
    ExpiresAfter,
    NeverExpires,
    all_overlap_pairs,
)
from analysis_invariants import check_calendar_overlaps_are_well_formed_and_complete, permuted
from app.domain.analysis.calendar_overlaps import calendar_overlaps


def overlaps_of(example: Example):
    """Перетини й прапорець повноти для набору за вичерпаного часу, що не спливає."""
    return calendar_overlaps(example.snapshot, NeverExpires())  # type: ignore[arg-type]


def overlaps_by_pair(overlaps) -> dict[frozenset[str], object]:
    pairs = {frozenset(o.lesson_ids): o for o in overlaps}
    assert len(pairs) == len(overlaps), "пара занять не повторюється"
    return pairs


def lesson_pair(example: Example, *labels: str) -> frozenset[str]:
    return frozenset(example.lesson(label) for label in labels)


def assert_overlap(overlap, *, kind: str, day: int, start: str, end: str, weeks: list[int]) -> None:
    assert overlap.kind == kind
    assert overlap.day == day
    assert (overlap.overlap_start_time, overlap.overlap_end_time) == (start, end)
    assert list(overlap.weeks) == weeks


def assert_only_pair(example: Example, labels: tuple[str, ...], **window) -> object:
    overlaps, complete = overlaps_of(example)
    assert complete is True
    by_pair = overlaps_by_pair(overlaps)
    assert set(by_pair) == {lesson_pair(example, *labels)}
    overlap = by_pair[lesson_pair(example, *labels)]
    assert_overlap(overlap, **window)
    return overlap


# --- Немає перетинів -------------------------------------------------------------------------------


@pytest.mark.parametrize("example", [D1, D5, D5_2, D4_AFTER], ids=lambda e: e.name)
def test_no_overlaps_when_nothing_intersects(example):
    """D1: лекція А — одне заняття для А1 і А2 і не конфліктує сама із собою; D5: тижні 1–7 і 8–14; D5.2: суміжні
    заняття; D4 після: А2 (тижні 8–14) і Б1 (1–7) не мають спільних тижнів."""
    overlaps, complete = overlaps_of(example)
    assert overlaps == []
    assert complete is True


def test_d4_before_no_overlap_is_established_for_the_unchecked_pair():
    overlaps, complete = overlaps_of(D4_BEFORE)
    assert overlaps == [], "для А2–Б1 невідомі тижні: ні накладки, ні її відсутності не стверджується"
    assert complete is True


# --- D1 після зміни, D2.1, D2.2 --------------------------------------------------------------------


def test_d1_changed_overlap_b2_with_lecture_is_between_different_disciplines():
    overlap = assert_only_pair(
        D1_CHANGED,
        ("Б2", "Лекція А"),
        kind="CROSS_DISCIPLINE",
        day=5,
        start="10:20",
        end="11:40",
        weeks=list(range(1, 15)),
    )
    assert overlap.joint_group_ids == []


def test_d2_1_overlaps_are_between_alternatives_of_different_disciplines():
    overlaps, complete = overlaps_of(D2_1)
    assert complete is True
    expected = {
        lesson_pair(D2_1, "Б1", "В2"),
        lesson_pair(D2_1, "Б1", "Е1"),
        lesson_pair(D2_1, "В2", "Е1"),
        lesson_pair(D2_1, "Б2", "В1"),
    }
    by_pair = overlaps_by_pair(overlaps)
    assert set(by_pair) == expected
    for overlap in by_pair.values():
        assert overlap.kind == "CROSS_DISCIPLINE" and overlap.joint_group_ids == []
        assert (overlap.overlap_start_time, overlap.overlap_end_time) == ("08:30", "09:50")


def test_d2_2_new_direct_overlap_b1_e2_on_thursday():
    overlaps, complete = overlaps_of(D2_2)
    assert complete is True
    by_pair = overlaps_by_pair(overlaps)
    assert lesson_pair(D2_2, "Б1#2", "Е2#2") in by_pair
    new = by_pair[lesson_pair(D2_2, "Б1#2", "Е2#2")]
    assert_overlap(new, kind="CROSS_DISCIPLINE", day=4, start="08:30", end="09:50", weeks=list(range(1, 15)))
    # Попередні перетини D2.1 зберігаються.
    for pair in (("Б1", "В2"), ("Б1", "Е1"), ("В2", "Е1"), ("Б2", "В1")):
        assert lesson_pair(D2_2, *pair) in by_pair
    assert len(by_pair) == 5


# --- Набори без спільного рішення (лише геометрія перетину; неминучість — 3.5) ---------------------


def test_d3_1_practice_overlap_window():
    overlap = assert_only_pair(
        D3_1,
        ("А1", "Б1"),
        kind="CROSS_DISCIPLINE",
        day=1,
        start="09:00",
        end="09:50",
        weeks=list(range(1, 15)),
    )
    assert overlap.joint_group_ids == []


def test_d3_2_lecture_overlap_window_and_practices_do_not_overlap_each_other():
    overlap = assert_only_pair(
        D3_2,
        ("Лекція А", "Лекція Б"),
        kind="CROSS_DISCIPLINE",
        day=1,
        start="09:00",
        end="09:50",
        weeks=list(range(1, 15)),
    )
    assert overlap.joint_group_ids == []  # А1 і Б1 між собою не перетинаються: пара лише одна (assert_only_pair)


@pytest.mark.parametrize(
    ("example", "start", "end", "weeks"),
    [(D5_1, "08:30", "09:50", [7]), (D5_3, "09:40", "09:50", list(range(1, 8)))],
    ids=["D5.1", "D5.3"],
)
def test_d5_overlap_windows(example, start, end, weeks):
    assert_only_pair(example, ("X1", "Y1"), kind="CROSS_DISCIPLINE", day=1, start=start, end=end, weeks=weeks)


def test_partial_no_solution_still_lists_the_overlap_of_verified_groups():
    overlaps, complete = overlaps_of(PARTIAL_NO_SOLUTION)
    assert complete is True
    assert lesson_pair(PARTIAL_NO_SOLUTION, "X1", "Y1") in overlaps_by_pair(overlaps)


# --- Види перетину (domain-model.md §5.4) ---------------------------------------------------------


def test_internal_group_overlap_lecture_with_practice():
    overlap = assert_only_pair(
        INTERNAL,
        ("Лекція К", "К1"),
        kind="INTERNAL_GROUP",
        day=1,
        start="09:00",
        end="09:50",
        weeks=list(range(1, 15)),
    )
    assert overlap.joint_group_ids == [INTERNAL.g("К1")]


def test_alternative_groups_overlap_is_not_a_conflict_of_joint_attendance():
    overlap = assert_only_pair(
        ALTERNATIVES,
        ("К1", "К2"),
        kind="ALTERNATIVE_GROUPS",
        day=1,
        start="08:30",
        end="09:50",
        weeks=list(range(1, 15)),
    )
    assert overlap.joint_group_ids == []
    assert overlap.is_inevitable is None and overlap.proof_scope is None


# --- Інваріанти для кожного набору (Епік 3 §11.3) -------------------------------------------------


@pytest.mark.parametrize("example", ALL_EXAMPLES, ids=lambda e: e.name)
def test_invariant_calendar_overlaps_are_well_formed_and_complete(example):
    overlaps, complete = overlaps_of(example)
    check_calendar_overlaps_are_well_formed_and_complete(example, overlaps)
    assert complete is True, "усі пари PLACEABLE-занять перевірено"


# --- Час і порядок входу --------------------------------------------------------------------------


def test_expired_deadline_does_not_claim_a_complete_overview():
    overlaps, complete = calendar_overlaps(D2_1.snapshot, ExpiredNow())  # type: ignore[arg-type]
    assert complete is False, "час спливає одразу: огляд не може бути повним"
    assert {frozenset(o.lesson_ids) for o in overlaps} <= all_overlap_pairs(D2_1.snapshot)


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2], ids=lambda e: e.name)
def test_deadline_expiring_after_n_checks_shows_only_proved_pairs(example):
    expected = all_overlap_pairs(example.snapshot)
    flags: list[bool] = []
    for checks in [*range(0, 40), 100, 1_000, 100_000]:
        overlaps, complete = calendar_overlaps(example.snapshot, ExpiresAfter(checks))  # type: ignore[arg-type]
        pairs = {frozenset(o.lesson_ids) for o in overlaps}
        assert pairs <= expected, "показані перетини перевірені, не вигадані"
        if complete:
            assert pairs == expected
        flags.append(complete)
    assert flags[0] is False and flags[-1] is True
    assert flags == sorted(flags), "більший бюджет не повертає незавершений огляд після завершеного"


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2, INTERNAL, ALTERNATIVES], ids=lambda e: e.name)
def test_overlaps_are_deterministic_and_do_not_depend_on_input_order(example):
    first, _ = overlaps_of(example)
    second, _ = overlaps_of(example)
    assert [o.model_dump() for o in first] == [o.model_dump() for o in second]
    rng = random.Random(20261123)
    for _ in range(5):
        shuffled, complete = calendar_overlaps(permuted(example.snapshot, rng), NeverExpires())  # type: ignore[arg-type]
        assert complete is True
        assert {frozenset(o.lesson_ids): o.model_dump() for o in shuffled} == {
            frozenset(o.lesson_ids): o.model_dump() for o in first
        }
