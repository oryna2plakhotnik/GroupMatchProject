"""Таймаут і детермінізм ядра аналізу (Епік 3 §11.3; ADR-0006, НП-4). БД не потрібна.

Таймаут — лише серверна перевірка `deadline` усередині обходу: `ExpiredNow`/`ExpiresAfter(N)` імітують вичерпаний бюджет
у фіксованій точці, `MonotonicDeadline` — справжній бюджет на монотонному годиннику. За `TIMED_OUT` не публікуються
остаточні категорії, пакети й орієнтири; `NO_COMPATIBLE_SOLUTION` не встановлюється, а будь-яка заява про існування
сумісного набору мусить бути правдивою. Тести зеленіють після 3.5 (таймаут) і 3.4 (детермінізм).
"""

import dataclasses
import random
import time

import pytest
from analysis_examples import (
    D1,
    D2_1,
    D2_2,
    D3_1,
    D3_2,
    D4_BEFORE,
    D5_1,
    MIXED,
    ExpiredNow,
    ExpiresAfter,
    MonotonicDeadline,
    NeverExpires,
    all_overlap_pairs,
    all_selections,
    build,
    canonical_result,
    categories_and_compatibility,
    compatible_selections,
    feasible_group_ids,
    lecture,
    practice,
    selection_lesson_ids,
    weeks,
)

from app.domain.analysis import analyze

TIMEOUT_EXAMPLES = [D1, D2_1, D3_1, D3_2, D5_1, D4_BEFORE]


def assert_timed_out_result(result, example) -> None:
    """Інваріанти результату, що не завершився (api.md §8 «TIMED_OUT»; domain-model.md §8)."""
    snapshot = example.snapshot
    assert result.timed_out is True
    assert result.classification_complete is False
    assert result.outcome != "NO_COMPATIBLE_SOLUTION", "таймаут не доводить відсутності рішення"
    if result.outcome == "COMPATIBLE_SELECTION_FOUND":
        assert compatible_selections(snapshot), "факт існування набору мусить бути доведеним"
    assert result.linked_packages == []
    assert result.registration_guide == []
    assert any(w.code == "TIME_LIMIT" for w in result.warnings)
    assert not any(w.code == "NO_SOLUTION_IN_SCOPE" for w in result.warnings)
    for analysis in result.discipline_analysis:
        assert analysis.category is None, "остаточна категорія не публікується"
        assert analysis.admissible_group_count is None
    feasible = feasible_group_ids(snapshot)
    has_solution = bool(compatible_selections(snapshot))
    for group in result.group_categories:
        assert group.replacement_type is None and group.single_replacement is None and group.package_ids == []
        if has_solution and group.compatibility == "FEASIBLE":
            assert group.group_id in feasible
        if has_solution and group.compatibility == "NOT_FEASIBLE":
            assert group.group_id not in feasible
    pairs = {frozenset(o.lesson_ids) for o in result.calendar_overlaps}
    assert pairs <= all_overlap_pairs(snapshot), "показані перетини перевірені, не вигадані"
    if result.overlap_overview_complete:
        assert pairs == all_overlap_pairs(snapshot)
    else:
        assert any(w.code == "OVERLAP_OVERVIEW_NOT_FINISHED" for w in result.warnings)
    selections = all_selections(snapshot)
    for overlap in result.calendar_overlaps:
        if overlap.is_inevitable is True:
            pair = set(overlap.lesson_ids)
            assert all(pair <= selection_lesson_ids(snapshot, list(s.values())) for s in selections)


@pytest.mark.parametrize("example", TIMEOUT_EXAMPLES, ids=lambda e: e.name)
def test_expired_deadline_gives_timed_out_without_unproved_claims(example):
    result = analyze(example.snapshot, example.scope, ExpiredNow())  # type: ignore[arg-type]
    assert_timed_out_result(result, example)


@pytest.mark.parametrize("example", [D1, D2_1, D3_1], ids=lambda e: e.name)
def test_deadline_expiring_after_n_checks_is_monotonic_and_never_wrong(example):
    full = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert full.timed_out is False
    flags: list[bool] = []
    for checks in [*range(0, 40), 100, 1_000, 100_000]:
        result = analyze(example.snapshot, example.scope, ExpiresAfter(checks))  # type: ignore[arg-type]
        flags.append(result.timed_out)
        if result.timed_out:
            assert_timed_out_result(result, example)
        else:
            assert canonical_result(result) == canonical_result(full), "достатній бюджет дає той самий результат"
    assert flags[0] is True, "бюджет, що спливає одразу, зупиняє обчислення"
    assert flags[-1] is False, "достатній бюджет завершує обчислення"
    assert flags == sorted(flags, reverse=True), "більший бюджет не повертає TIMED_OUT після завершення"


def _heavy_example():
    """10 дисциплін по 6 безконфліктних груп і дві дисципліни, чиї єдині групи конфліктують лише між собою.

    Повного сумісного вибору немає, але наївний обхід у порядку дисциплін перебирає 6^10 комбінацій, перш ніж
    дійти до конфлікту: набір штучно важкий для обходу без раннього відкидання й ефективних перевірок.
    """
    slots = [(day, hour) for day in ("Пн", "Вт", "Ср", "Чт", "Пт") for hour in range(8, 20)]
    rows = []
    index = 0
    for discipline in range(10):
        for group in range(6):
            day, hour = slots[index]
            index += 1
            rows.append(practice(f"Д{discipline}{group}", day, f"{hour:02d}:00", f"{hour + 1:02d}:00"))
    rows.append(practice("Р1", "Пн", "08:00", "09:00", weeks(15, 15)))
    rows.append(practice("Q1", "Пн", "08:00", "09:00", weeks(15, 15)))
    return build("Важкий набір", rows)


def test_heavy_example_finishes_within_budget_plus_one_second():
    example = _heavy_example()
    started = time.monotonic()
    result = analyze(example.snapshot, "FULL", MonotonicDeadline(0.5))
    elapsed = time.monotonic() - started
    assert elapsed <= 0.5 + 1.0, f"обчислення не зупинилося після бюджету: {elapsed:.2f} с"
    if result.timed_out:
        assert result.classification_complete is False
        assert result.outcome == "UNDETERMINED", "сумісного набору не існує, а відсутність рішення не доведена"
        assert result.linked_packages == [] and result.registration_guide == []
        assert any(w.code == "TIME_LIMIT" for w in result.warnings)
        assert all(d.category is None for d in result.discipline_analysis)
    else:
        assert result.outcome == "NO_COMPATIBLE_SOLUTION" and result.classification_complete is True


# --- Детермінізм (НП-4) ----------------------------------------------------------------------------


@pytest.mark.parametrize("example", [D1, D2_1, D2_2, D3_1, D3_2, D4_BEFORE, MIXED], ids=lambda e: e.name)
def test_two_runs_on_the_same_snapshot_give_identical_results(example):
    first = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    second = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert canonical_result(first) == canonical_result(second)
    assert [o.model_dump() for o in first.calendar_overlaps] == [o.model_dump() for o in second.calendar_overlaps]
    assert [w.model_dump() for w in first.warnings] == [w.model_dump() for w in second.warnings]
    assert first.reference_selection == second.reference_selection, "внутрішній опорний контекст детермінований"
    assert first.scope == second.scope


def _permuted(snapshot, rng: random.Random):
    def shuffled(items):
        items = list(items)
        rng.shuffle(items)
        return tuple(items)

    return dataclasses.replace(
        snapshot,
        disciplines=shuffled(snapshot.disciplines),
        groups=shuffled(dataclasses.replace(g, lesson_ids=shuffled(g.lesson_ids)) for g in snapshot.groups),
        lessons=shuffled(
            dataclasses.replace(lesson, group_ids=shuffled(lesson.group_ids)) for lesson in snapshot.lessons
        ),
    )


@pytest.mark.parametrize("example", [D1, D2_1, D2_2, D3_1, MIXED], ids=lambda e: e.name)
def test_permuting_input_lists_does_not_change_categories_or_compatibility(example):
    base = categories_and_compatibility(analyze(example.snapshot, example.scope, NeverExpires()))  # type: ignore[arg-type]
    rng = random.Random(20261123)
    for _ in range(5):
        permuted = _permuted(example.snapshot, rng)
        result = analyze(permuted, example.scope, NeverExpires())  # type: ignore[arg-type]
        assert categories_and_compatibility(result) == base


def test_lecture_helper_is_one_lesson_shared_by_all_groups():
    """Страхувальний тест допоміжного модуля: лекція — одне заняття з groupIds усіх груп (Епік 3 §11.1)."""
    example = build(
        "Лекція",
        [
            lecture("А", "Пт", "10:20", "11:40"),
            practice("А1", "Пн", "08:30", "09:50"),
            practice("А2", "Вт", "08:30", "09:50"),
        ],
    )
    lectures = [lesson for lesson in example.snapshot.lessons if lesson.type == "LECTURE"]
    assert len(lectures) == 1
    assert set(lectures[0].group_ids) == {example.g("А1"), example.g("А2")}
    assert all(lectures[0].id in group.lesson_ids for group in example.snapshot.groups)
