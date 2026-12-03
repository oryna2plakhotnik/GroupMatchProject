"""Контракт аналізу (api.md §7–§8; data-model.md §5.1; Епік 3 §6.1).

Публічні DTO повторюють api.md §8 дослівно за назвами полів і enum. Каталог повторно використовує DTO входу.
`StoredAnalysisPayload` і `ReferenceSelectionItem` — внутрішні моделі для `analysis_results.payload`:
вони не потрапляють у response_model і OpenAPI, а внутрішній опорний набір не віддається клієнту.
"""

from datetime import datetime
from typing import Any, Literal

from pydantic import model_validator

from app.schemas.common import ApiModel, Time
from app.schemas.errors import ErrorObject
from app.schemas.input import DisciplineDTO, GroupDTO, InputIssue, LessonDTO, UnresolvedRecordDTO
from app.schemas.session import PeriodDTO

AnalysisScopeKind = Literal["FULL", "VERIFIED_SUBSET"]
ExecutionStatus = Literal["NOT_CALCULATED", "RUNNING", "COMPLETED", "TIMED_OUT", "FAILED"]
Coverage = Literal["FULL", "PARTIAL"]
Outcome = Literal["COMPATIBLE_SELECTION_FOUND", "NO_COMPATIBLE_SOLUTION", "UNDETERMINED"]
ClassificationMode = Literal["GLOBAL", "LOCAL", "NONE"]
ProofScope = Literal["FULL_PLAN", "VERIFIED_SUBSET"]
ContextMode = Literal["GLOBAL", "LOCAL"]
ReplacementType = Literal["SINGLE", "LINKED"]
Compatibility = Literal["FEASIBLE", "NOT_FEASIBLE", "UNCHECKED", "UNDETERMINED"]
DisciplineCategory = Literal["ONLY_COMPATIBLE", "LINKED", "INDEPENDENT", "NO_CONFLICT_FREE_GROUP"]
Qualification = Literal["ONLY_VERIFIED_OPTION", "UNVERIFIED", "NO_GROUP_CHOICE", "NOT_FINISHED"]


class AnalysisStartIn(ApiModel):
    """Тіло POST /analysis (endpoint з'являється в 3.6)."""

    scope: AnalysisScopeKind


class AnalysisScope(ApiModel):
    included_discipline_ids: list[str]
    included_group_ids: list[str]
    unaccounted_discipline_ids: list[str]
    unchecked_group_ids: list[str]


class DisciplineAnalysis(ApiModel):
    discipline_id: str
    classification_mode: ClassificationMode
    category: DisciplineCategory | None
    qualification: Qualification | None
    found_group_count: int
    admissible_group_count: int | None
    explanation: str


class SelectionCondition(ApiModel):
    discipline_id: str
    group_id: str


class SingleReplacementContext(ApiModel):
    from_group_id: str
    to_group_id: str
    mode: ContextMode
    conditions: list[SelectionCondition]
    proof_scope: ProofScope
    explanation: str


class GroupAnalysis(ApiModel):
    group_id: str
    discipline_id: str
    compatibility: Compatibility
    replacement_type: ReplacementType | None
    single_replacement: SingleReplacementContext | None
    package_ids: list[str]


class GroupChange(ApiModel):
    discipline_id: str
    from_group_id: str
    to_group_id: str


class ConflictDTO(ApiModel):
    lesson_ids: tuple[str, str]
    day: int
    overlap_start_time: Time
    overlap_end_time: Time
    weeks: list[int]
    is_inevitable: bool | None
    proof_scope: ProofScope
    explanation: str


class ChangePackage(ApiModel):
    id: str
    target_discipline_id: str
    target_group_id: str
    mode: ContextMode
    proof_scope: ProofScope
    changes: list[GroupChange]
    conditions: list[SelectionCondition]
    remaining_conflicts: list[ConflictDTO]
    is_example: Literal[True]
    explanation: str


class CalendarOverlapDTO(ApiModel):
    lesson_ids: tuple[str, str]
    kind: Literal["CROSS_DISCIPLINE", "INTERNAL_GROUP", "ALTERNATIVE_GROUPS", "FIXED_LECTURES"]
    joint_group_ids: list[str]
    day: int
    overlap_start_time: Time
    overlap_end_time: Time
    weeks: list[int]
    is_inevitable: bool | None
    proof_scope: ProofScope | None
    explanation: str


class ForcedConflictGroup(ApiModel):
    group_id: str
    # Пари занять `CalendarOverlapDTO.lessonIds`: перетини цієї групи із заняттями, обов'язковими за будь-якого вибору.
    overlap_lesson_ids: list[tuple[str, str]]


class ForcedConflict(ApiModel):
    """Неминучий за будь-якої групи (рішення Т1, 2026-12-02; domain-model.md §9).

    Кожна повна група дисципліни має перетин із заняттям, що входить до кожного вибору, тож накладку не уникнути
    заміною групи, а можна лише обрати, з ким перетинатися. Пари перетинів лишаються `isInevitable = null`.
    """

    discipline_id: str
    groups: list[ForcedConflictGroup]
    proof_scope: ProofScope
    explanation: str


class RegistrationHint(ApiModel):
    discipline_id: str
    group_id: str | None
    kind: Literal["FIRST_BY_LIMITED_CHOICE", "OPTIONS_OVERVIEW"]
    admissible_group_count: int
    reserve_types: list[ReplacementType]
    proof_scope: ProofScope
    message: str


class ResultWarning(ApiModel):
    code: Literal[
        "PARTIAL_DATA",
        "NO_SOLUTION_IN_SCOPE",
        "LOCAL_CLASSIFICATION",
        "TIME_LIMIT",
        "SINGLE_REPLACEMENTS_NOT_COMPOSABLE",
        "CHECK_INTERNAL_GROUP_CONFLICT",
        "OVERLAP_OVERVIEW_NOT_FINISHED",
    ]
    discipline_ids: list[str]
    message: str


class AnalysisCatalog(ApiModel):
    """Усі дисципліни, групи й заняття семестру — не звужується до області підбору (data-model.md §5.2)."""

    disciplines: list[DisciplineDTO]
    groups: list[GroupDTO]
    lessons: list[LessonDTO]
    unresolved_records: list[UnresolvedRecordDTO]
    issues: list[InputIssue]


class AnalysisDetails(ApiModel):
    schema_version: Literal[2]
    period: PeriodDTO
    scope: AnalysisScope
    discipline_analysis: list[DisciplineAnalysis]
    group_categories: list[GroupAnalysis]
    linked_packages: list[ChangePackage]
    catalog: AnalysisCatalog
    calendar_overlaps: list[CalendarOverlapDTO]
    overlap_overview_complete: bool
    registration_guide: list[RegistrationHint]
    warnings: list[ResultWarning]
    # Обов'язкове у відповіді (api.md §8). У збережених до рішення 2026-12-02 результатах поля немає: при читанні
    # `_default_forced_conflicts` підставляє порожній перелік, тож у схемі воно не має default і лишається required.
    forced_conflicts: list[ForcedConflict]

    @model_validator(mode="before")
    @classmethod
    def _default_forced_conflicts(cls, data: Any) -> Any:
        if isinstance(data, dict) and "forcedConflicts" not in data and "forced_conflicts" not in data:
            return {**data, "forcedConflicts": []}
        return data


class AnalysisDTO(ApiModel):
    id: str
    input_revision: int
    execution_status: ExecutionStatus
    coverage: Coverage | None
    outcome: Outcome
    classification_complete: bool
    calculated_at: datetime | None
    error: ErrorObject | None
    details: AnalysisDetails | None

    @model_validator(mode="after")
    def _state_invariants(self) -> "AnalysisDTO":
        """Інваріанти станів api.md §8 (AnalysisDTO, RegistrationHint)."""
        status, details = self.execution_status, self.details
        if status in ("NOT_CALCULATED", "RUNNING"):
            _require(details is None, "details = null")
            _require(self.calculated_at is None, "calculatedAt = null")
            _require(not self.classification_complete, "classificationComplete = false")
            _require(self.outcome == "UNDETERMINED", "outcome = UNDETERMINED")
        elif status == "FAILED":
            _require(details is None, "details = null")
            _require(self.error is not None, "error != null")
        elif status == "TIMED_OUT":
            _require(not self.classification_complete, "classificationComplete = false")
            _require(self.calculated_at is None, "calculatedAt = null")
            _require(self.outcome != "NO_COMPATIBLE_SOLUTION", "outcome != NO_COMPATIBLE_SOLUTION")
            if details is not None:
                _require(not details.linked_packages, "linkedPackages = []")
                _require(not details.registration_guide, "registrationGuide = []")
        else:  # COMPLETED
            _require(details is not None, "details обов'язковий")
            _require(self.calculated_at is not None, "calculatedAt обов'язковий")
            _require(self.classification_complete, "classificationComplete = true")
            if details is not None:
                _require(details.overlap_overview_complete, "details.overlapOverviewComplete = true")
                if self.outcome != "COMPATIBLE_SELECTION_FOUND":
                    _require(not details.registration_guide, "registrationGuide лише за спільного рішення")
        return self


def _require(condition: bool, rule: str) -> None:
    if not condition:
        raise ValueError(f"Порушено інваріант стану AnalysisDTO: {rule}.")


# --- Внутрішні моделі analysis_results.payload (data-model.md §5.1) --------------------------------


class ReferenceSelectionItem(ApiModel):
    discipline_id: str
    group_id: str | None
    reason: Literal["REFERENCE", "NO_SCHEDULED_CLASSES", "UNACCOUNTED"]


class StoredAnalysisPayload(ApiModel):
    schema_version: Literal[2]
    reference_selection: list[ReferenceSelectionItem]
    details: AnalysisDetails
