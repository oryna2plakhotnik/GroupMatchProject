"""Вхід і вихід ядра аналізу (Епік 3 §6.2).

Знімок — незмінна копія ефективного набору (`domain/effective.py`), яку будує сервіс. Ядро не читає системний
час: обмеження бюджету перевіряє лише через `deadline` (ADR-0006).
"""

from dataclasses import dataclass, field
from typing import Protocol

from app.schemas.analysis import (
    AnalysisScope,
    CalendarOverlapDTO,
    ChangePackage,
    Coverage,
    DisciplineAnalysis,
    ForcedConflict,
    GroupAnalysis,
    Outcome,
    ReferenceSelectionItem,
    RegistrationHint,
    ResultWarning,
)
from app.schemas.common import LessonType
from app.schemas.input import DisciplineStatus, GroupStatus, PlacementStatus


@dataclass(frozen=True)
class DisciplineSnapshot:
    id: str
    status: DisciplineStatus
    data_complete: bool


@dataclass(frozen=True)
class GroupSnapshot:
    id: str
    discipline_id: str
    status: GroupStatus
    # Обов'язкові заняття групи: її практичні та всі спільні лекції дисципліни (НП-2).
    lesson_ids: tuple[str, ...]


@dataclass(frozen=True)
class LessonSnapshot:
    id: str
    discipline_id: str
    type: LessonType | None
    group_ids: tuple[str, ...]
    day: int | None
    start_time: str | None
    end_time: str | None
    weeks: tuple[int, ...] | None
    placement: PlacementStatus


@dataclass(frozen=True)
class AnalysisSnapshot:
    disciplines: tuple[DisciplineSnapshot, ...]
    groups: tuple[GroupSnapshot, ...]
    lessons: tuple[LessonSnapshot, ...]


class Deadline(Protocol):
    """Бюджет обчислення: ядро регулярно викликає `expired()` усередині обходу (ADR-0006, НП-4)."""

    def expired(self) -> bool: ...


@dataclass(frozen=True)
class AnalysisResult:
    """Висновки ядра; каталог і таблична частина AnalysisDTO додаються сервісом."""

    outcome: Outcome
    coverage: Coverage | None
    classification_complete: bool
    timed_out: bool
    scope: AnalysisScope
    discipline_analysis: list[DisciplineAnalysis] = field(default_factory=list)
    group_categories: list[GroupAnalysis] = field(default_factory=list)
    linked_packages: list[ChangePackage] = field(default_factory=list)
    calendar_overlaps: list[CalendarOverlapDTO] = field(default_factory=list)
    overlap_overview_complete: bool = False
    forced_conflicts: list[ForcedConflict] = field(default_factory=list)
    registration_guide: list[RegistrationHint] = field(default_factory=list)
    warnings: list[ResultWarning] = field(default_factory=list)
    reference_selection: list[ReferenceSelectionItem] = field(default_factory=list)
