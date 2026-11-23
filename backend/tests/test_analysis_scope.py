"""Область перевірки для дисциплін без вибору групи (Епік 3 §14, п. 8–9; domain-model.md §4, §6.1)."""

from app.domain.analysis import Deadline, analyze
from app.domain.analysis.model import AnalysisSnapshot, DisciplineSnapshot, GroupSnapshot
from app.domain.analysis.scope import build_scope
from tests.analysis_examples import NeverExpires, uid


def _snapshot() -> AnalysisSnapshot:
    """Дисципліна з вибором (A: A1 COMPLETE) і дисципліна NO_SCHEDULED_CLASSES (N) з неперевіреною групою N1."""
    return AnalysisSnapshot(
        disciplines=(
            DisciplineSnapshot(id=uid("A"), status="REGULAR", data_complete=True),
            DisciplineSnapshot(id=uid("N"), status="NO_SCHEDULED_CLASSES", data_complete=True),
        ),
        groups=(
            GroupSnapshot(id=uid("A1"), discipline_id=uid("A"), status="COMPLETE", lesson_ids=()),
            GroupSnapshot(id=uid("N1"), discipline_id=uid("N"), status="UNCHECKED_MISSING_DATA", lesson_ids=()),
        ),
        lessons=(),
    )


def test_no_scheduled_classes_discipline_is_included_but_has_no_group_choice():
    dto = build_scope(_snapshot()).dto()

    assert dto.included_discipline_ids == sorted([uid("A"), uid("N")]), "врахована, як і в POST /input/confirm"
    assert dto.included_group_ids == [uid("A1")], "її груп немає: вибору вона не потребує"
    assert dto.unaccounted_discipline_ids == []
    assert dto.unchecked_group_ids == [], "domain-model.md §3.5: групи такої дисципліни не UNCHECKED"


def test_groups_of_no_scheduled_classes_discipline_stay_in_result_without_unchecked():
    deadline: Deadline = NeverExpires()
    result = analyze(_snapshot(), "FULL", deadline)

    group = next(g for g in result.group_categories if g.group_id == uid("N1"))
    assert group.compatibility == "UNDETERMINED", "domain-model.md §6.1: допустимість не обчислюється"
    assert group.replacement_type is None and group.package_ids == []
    assert result.coverage == "FULL"
