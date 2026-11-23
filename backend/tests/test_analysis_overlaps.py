"""Предикат часового перетину занять (Епік 3, частина 3.2; domain-model.md §5.3; requirements.md §6.0 п. 6–7).

Чиста функція `lessons_overlap` у `app/domain/analysis/overlap.py`: БД не потрібна. Вона повертає вікно перетину
(`Overlap`: день, початок і кінець спільного інтервалу, спільні тижні за зростанням) або `None`. Її викликають
`calendarOverlaps` (3.3) і пошук/категоризація (3.4, 3.5): власних копій предиката немає.

Тести `calendarOverlaps` (`kind`, `jointGroupIds`, пари каталогу) фіксуються окремим комітом у гілці 3.3.
"""

import pytest

from app.domain.analysis.model import LessonSnapshot
from app.domain.analysis.overlap import Overlap, lessons_overlap

ALL_WEEKS = tuple(range(1, 15))


def lesson(
    lesson_id: str,
    *,
    day: int | None = 1,
    start: str | None = "08:30",
    end: str | None = "09:50",
    weeks: tuple[int, ...] | None = ALL_WEEKS,
    placement: str = "PLACEABLE",
    discipline: str = "d1",
) -> LessonSnapshot:
    return LessonSnapshot(
        id=lesson_id,
        discipline_id=discipline,
        type="PRACTICE",
        group_ids=(),
        day=day,
        start_time=start,
        end_time=end,
        weeks=weeks,
        placement=placement,  # type: ignore[arg-type]
    )


def test_partial_time_overlap_returns_window():
    a = lesson("a", start="08:30", end="09:50")
    b = lesson("b", start="09:00", end="10:20", discipline="d2")
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="09:00", end_time="09:50", weeks=ALL_WEEKS)


def test_contained_interval_returns_inner_window():
    a = lesson("a", start="08:00", end="12:00")
    b = lesson("b", start="09:00", end="10:20", discipline="d2")
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="09:00", end_time="10:20", weeks=ALL_WEEKS)


def test_identical_interval_overlaps():
    a = lesson("a")
    b = lesson("b", discipline="d2")
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="08:30", end_time="09:50", weeks=ALL_WEEKS)


def test_adjacent_lessons_do_not_overlap():
    """D5.2: заняття впритул (кінець 09:50 = початок 09:50) не конфліктують; час переходу не враховується."""
    a = lesson("a", start="08:30", end="09:50", weeks=tuple(range(1, 8)))
    b = lesson("b", start="09:50", end="11:10", weeks=tuple(range(1, 8)), discipline="d2")
    assert lessons_overlap(a, b) is None
    assert lessons_overlap(b, a) is None


def test_ten_minute_overlap_is_a_conflict():
    """D5.3: 09:40–11:00 проти 08:30–09:50 — перетин 09:40–09:50 на тижнях 1–7."""
    weeks = tuple(range(1, 8))
    a = lesson("a", start="08:30", end="09:50", weeks=weeks)
    b = lesson("b", start="09:40", end="11:00", weeks=weeks, discipline="d2")
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="09:40", end_time="09:50", weeks=weeks)


def test_different_days_do_not_overlap():
    a = lesson("a", day=1)
    b = lesson("b", day=2, discipline="d2")
    assert lessons_overlap(a, b) is None


def test_no_shared_week_means_no_overlap():
    """D5: однаковий день і час, але тижні 1–7 і 8–14 не перетинаються."""
    a = lesson("a", weeks=tuple(range(1, 8)))
    b = lesson("b", weeks=tuple(range(8, 15)), discipline="d2")
    assert lessons_overlap(a, b) is None


def test_single_shared_week_is_enough():
    """D5.1: тижні 1–7 і 7–14 мають спільний тиждень 7."""
    a = lesson("a", weeks=tuple(range(1, 8)))
    b = lesson("b", weeks=tuple(range(7, 15)), discipline="d2")
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="08:30", end_time="09:50", weeks=(7,))


def test_shared_weeks_are_sorted_ascending_regardless_of_input_order():
    a = lesson("a", weeks=(9, 3, 1, 5))
    b = lesson("b", weeks=(5, 1, 9, 12), discipline="d2")
    result = lessons_overlap(a, b)
    assert result is not None
    assert result.weeks == (1, 5, 9)


def test_predicate_is_symmetric():
    a = lesson("a", start="08:30", end="09:50", weeks=(1, 2, 3))
    b = lesson("b", start="09:00", end="10:20", weeks=(2, 3, 4), discipline="d2")
    assert lessons_overlap(a, b) == lessons_overlap(b, a)
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="09:00", end_time="09:50", weeks=(2, 3))


def test_time_comparison_is_by_clock_not_by_digits():
    """«09:50» раніше за «10:20»: порівняння за часом, а не за кількістю цифр."""
    a = lesson("a", start="09:50", end="11:10")
    b = lesson("b", start="10:20", end="11:40", discipline="d2")
    assert lessons_overlap(a, b) == Overlap(day=1, start_time="10:20", end_time="11:10", weeks=ALL_WEEKS)


def test_lesson_does_not_overlap_itself():
    """Спільна лекція — один запис: сама з собою не конфліктує (requirements.md §6.6 п. 7)."""
    lecture = lesson("lecture")
    assert lessons_overlap(lecture, lecture) is None


def test_same_id_with_equal_data_is_not_a_pair():
    assert lessons_overlap(lesson("same"), lesson("same")) is None


@pytest.mark.parametrize(
    "unknown",
    [
        {"day": None},
        {"start": None},
        {"end": None},
        {"weeks": None},
    ],
    ids=["day", "start", "end", "weeks"],
)
def test_unknown_coordinates_never_produce_an_overlap(unknown):
    """D4: невідомі день, час або тижні не дають ні накладки, ні її відсутності (None — «не встановлено»)."""
    known = lesson("known", discipline="d2")
    partial = lesson("partial", **unknown)
    assert lessons_overlap(partial, known) is None
    assert lessons_overlap(known, partial) is None


def test_unplaced_lesson_is_not_compared_even_with_known_coordinates():
    known = lesson("known", discipline="d2")
    unplaced = lesson("unplaced", placement="UNPLACED")
    assert lessons_overlap(unplaced, known) is None
    assert lessons_overlap(known, unplaced) is None


def test_empty_week_list_is_not_a_shared_week():
    a = lesson("a", weeks=())
    b = lesson("b", weeks=ALL_WEEKS, discipline="d2")
    assert lessons_overlap(a, b) is None


def test_same_discipline_lessons_are_compared_the_same_way():
    """Предикат не залежить від дисциплін: різницю (`kind`) визначає `calendarOverlaps` (3.3), не предикат."""
    a = lesson("a", discipline="d1")
    b = lesson("b", discipline="d1")
    assert lessons_overlap(a, b) is not None


def test_predicate_does_not_mutate_or_depend_on_input_order_of_arguments():
    a = lesson("a", weeks=(1, 2, 3))
    b = lesson("b", weeks=(3, 4), discipline="d2")
    first = lessons_overlap(a, b)
    second = lessons_overlap(a, b)
    assert first == second
    assert a.weeks == (1, 2, 3) and b.weeks == (3, 4)
