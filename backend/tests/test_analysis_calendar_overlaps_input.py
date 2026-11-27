"""Некоректний час заняття в каталозі не мовчить в огляді перетинів (рев'ю PR #172): `ValueError`, як у предикаті."""

from dataclasses import replace

import pytest
from analysis_examples import D1, NeverExpires

from app.domain.analysis.calendar_overlaps import calendar_overlaps
from app.domain.analysis.model import AnalysisSnapshot


@pytest.mark.parametrize("bad", ["9:0", "abc", "09-30", ""])
def test_malformed_lesson_time_raises(bad):
    lessons = list(D1.snapshot.lessons)
    lessons[0] = replace(lessons[0], start_time=bad)
    snapshot = AnalysisSnapshot(D1.snapshot.disciplines, D1.snapshot.groups, tuple(lessons))
    with pytest.raises(ValueError):
        calendar_overlaps(snapshot, NeverExpires())  # type: ignore[arg-type]


@pytest.mark.parametrize("bad", ["9:0", "abc", "09-30"])
def test_malformed_time_of_a_lesson_without_candidate_pairs_raises(bad):
    """Єдине заняття з поганим часом не має кандидатів-пар, але формат усе одно перевіряється."""
    only = replace(D1.snapshot.lessons[0], start_time=bad, group_ids=())
    snapshot = AnalysisSnapshot(D1.snapshot.disciplines, (), (only,))
    with pytest.raises(ValueError):
        calendar_overlaps(snapshot, NeverExpires())  # type: ignore[arg-type]


@pytest.mark.parametrize("bad", ["٩:٣٠", "09:٣٠", "０９:３０"])
def test_non_ascii_digits_in_lesson_time_raise(bad):
    """`str.isdigit()` приймає юнікодні цифри; формат часу — лише ASCII `H:mm` / `HH:mm` (рев'ю PR #172)."""
    lessons = list(D1.snapshot.lessons)
    lessons[0] = replace(lessons[0], start_time=bad)
    snapshot = AnalysisSnapshot(D1.snapshot.disciplines, D1.snapshot.groups, tuple(lessons))
    with pytest.raises(ValueError):
        calendar_overlaps(snapshot, NeverExpires())  # type: ignore[arg-type]
