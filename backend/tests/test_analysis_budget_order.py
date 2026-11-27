"""Порядок використання бюджету в `analyze()`: спершу пошук, потім огляд перетинів (PR #172, рев'ю Copilot).

БД не потрібна. Факт існування спільного рішення важливіший за часткові перетини (api.md §8 «TIMED_OUT»):
огляд перетинів не може вичерпати бюджет раніше, ніж пошук доведе існування набору. Результат без
`overlapOverviewComplete = true` не може бути `COMPLETED` (api.md §8), тому за недоліченого огляду — `TIMED_OUT`.
"""

import pytest
from analysis_examples import D1_CHANGED, D2_1, D2_2, ExpiresAfter, NeverExpires

from app.domain.analysis import analyze
from app.domain.analysis.calendar_overlaps import calendar_overlaps


class CountingDeadline:
    """Не спливає, лише рахує звернення до `expired()`."""

    def __init__(self) -> None:
        self.calls = 0

    def expired(self) -> bool:
        self.calls += 1
        return False


def _calls_of_overlaps(example) -> int:
    counter = CountingDeadline()
    calendar_overlaps(example.snapshot, counter)  # type: ignore[arg-type]
    return counter.calls


def _calls_of_analyze(example) -> int:
    counter = CountingDeadline()
    analyze(example.snapshot, example.scope, counter)  # type: ignore[arg-type]
    return counter.calls


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2], ids=lambda e: e.name)
def test_search_budget_is_not_spent_by_the_overlap_overview(example):
    """Бюджету вистачає на весь пошук, але не на огляд перетинів: існування рішення доведено й повідомлене."""
    overlap_calls = _calls_of_overlaps(example)
    assert overlap_calls > 0
    result = analyze(example.snapshot, example.scope, ExpiresAfter(_calls_of_analyze(example) - overlap_calls))  # type: ignore[arg-type]
    assert result.timed_out is True
    assert result.outcome == "COMPATIBLE_SELECTION_FOUND"
    assert result.overlap_overview_complete is False
    assert result.classification_complete is False
    assert "OVERLAP_OVERVIEW_NOT_FINISHED" in {w.code for w in result.warnings}


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2], ids=lambda e: e.name)
def test_completed_result_always_has_a_complete_overlap_overview(example):
    total = _calls_of_analyze(example)
    for budget in range(total + 1):
        result = analyze(example.snapshot, example.scope, ExpiresAfter(budget))  # type: ignore[arg-type]
        if not result.timed_out:
            assert result.overlap_overview_complete is True
            assert "OVERLAP_OVERVIEW_NOT_FINISHED" not in {w.code for w in result.warnings}
        else:
            assert result.classification_complete is False
    full = analyze(example.snapshot, example.scope, NeverExpires())  # type: ignore[arg-type]
    assert full.timed_out is False and full.overlap_overview_complete is True


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2], ids=lambda e: e.name)
def test_search_not_proved_and_overview_on_expired_deadline_is_undetermined(example):
    """Бюджет вичерпано до доведення рішення: нічого не доведено, огляд не повний, перетини не вигадані."""
    result = analyze(example.snapshot, example.scope, ExpiresAfter(0))  # type: ignore[arg-type]
    assert result.timed_out is True
    assert result.outcome == "UNDETERMINED"
    assert result.overlap_overview_complete is False
    assert result.calendar_overlaps == []
    assert "OVERLAP_OVERVIEW_NOT_FINISHED" in {w.code for w in result.warnings}


@pytest.mark.parametrize("example", [D1_CHANGED, D2_1, D2_2], ids=lambda e: e.name)
def test_budget_ending_in_the_middle_of_the_overview_keeps_only_proved_overlaps(example):
    """Пошук завершено, бюджет спливає посеред огляду: перетини — лише доведені, огляд неповний, `TIMED_OUT`."""
    full, complete = calendar_overlaps(example.snapshot, NeverExpires())  # type: ignore[arg-type]
    assert complete is True and full
    overlap_calls = _calls_of_overlaps(example)
    search_calls = _calls_of_analyze(example) - overlap_calls
    full_ids = {tuple(o.lesson_ids) for o in full}
    seen_partial = False
    for extra in range(overlap_calls):
        result = analyze(example.snapshot, example.scope, ExpiresAfter(search_calls + extra))  # type: ignore[arg-type]
        assert result.timed_out is True
        assert result.outcome == "COMPATIBLE_SELECTION_FOUND"
        assert result.overlap_overview_complete is False
        assert {tuple(o.lesson_ids) for o in result.calendar_overlaps} <= full_ids
        seen_partial = seen_partial or bool(result.calendar_overlaps)
    if overlap_calls > 1:  # за єдиної пари-кандидата часткового стану немає
        assert seen_partial, "очікувався хоча б один бюджет із частково заповненим calendarOverlaps"
