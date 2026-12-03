"""Спільні DTO входу (api.md §3)."""

from typing import Literal

from app.schemas.common import ApiModel, DisciplineType, LessonType, Semester
from app.schemas.errors import ErrorObject
from app.schemas.session import PeriodDTO, Readiness

FileStatus = Literal["PROCESSING", "PROCESSED", "PROCESSED_WITH_WARNINGS", "FAILED"]
WarningCode = Literal[
    "PERIOD_UNCONFIRMED",
    "MISSING_FIELD",
    "AMBIGUOUS_NAME",
    "POSSIBLE_DUPLICATE",
    "UNSUPPORTED_LESSON_MODEL",
    "UNRESOLVED_MEMBERSHIP",
]
DisciplineStatus = Literal["NEEDS_MATCHING_CONFIRMATION", "NOT_FOUND_IN_SCHEDULE", "NO_SCHEDULED_CLASSES", "CONFIRMED"]
GroupStatus = Literal["COMPLETE", "UNCHECKED_MISSING_DATA"]
PlacementStatus = Literal["PLACEABLE", "UNPLACED"]
PlacementReason = Literal[
    "MAPPING_UNCONFIRMED",
    "PERIOD_UNCONFIRMED",
    "UNRESOLVED_MEMBERSHIP",
    "UNRESOLVED_DUPLICATE",
    "UNSUPPORTED_LESSON_MODEL",
    "MISSING_DAY",
    "MISSING_TIME",
    "INVALID_TIME",
    "MISSING_WEEKS",
    "AMBIGUOUS_DATA",
]
IssueCode = Literal[
    "MISSING_SCHEDULE",
    "MAPPING_UNCONFIRMED",
    "INCOMPLETE_GROUP",
    "PERIOD_UNCONFIRMED",
    "DISCIPLINE_PERIOD_UNCONFIRMED",
    "UNRESOLVED_DUPLICATE",
    "UNSUPPORTED_LESSON_MODEL",
    "UNRESOLVED_MEMBERSHIP",
]


class WarningDTO(ApiModel):
    code: WarningCode
    message: str
    record_ids: list[str]
    location: str | None


class FileDTO(ApiModel):
    id: str
    filename: str
    source_type: Literal["INP", "SCHEDULE"]
    format: Literal["PDF", "XLSX", "DOCX", "OTHER"]
    generation: int
    status: FileStatus
    period_confirmed: bool
    warnings: list[WarningDTO]
    error: ErrorObject | None


class ProvenanceSourceDTO(ApiModel):
    file_id: str
    generation: int
    source_record_id: str
    location: str


class ProvenanceDTO(ApiModel):
    sources: list[ProvenanceSourceDTO]
    added_manually: bool
    manually_edited_fields: list[str]


class DisciplineDTO(ApiModel):
    id: str
    name: str
    type: DisciplineType | None
    semester: Semester | None
    status: DisciplineStatus
    data_complete: bool
    provenance: ProvenanceDTO


class GroupDTO(ApiModel):
    id: str
    discipline_id: str
    name: str
    # Назва для показу: для груп тієї самої дисципліни з однаковою назвою додає джерело («1 (Розклад 2)»).
    display_name: str
    status: GroupStatus
    lesson_ids: list[str]
    provenance: ProvenanceDTO


class CalendarPlacementDTO(ApiModel):
    status: PlacementStatus
    reasons: list[PlacementReason]


class LessonDTO(ApiModel):
    id: str
    discipline_id: str
    type: LessonType | None
    group_ids: list[str]
    day: int | None
    start_time: str | None
    end_time: str | None
    weeks: list[int] | None
    room: str | None
    teacher: str | None
    calendar_placement: CalendarPlacementDTO
    provenance: ProvenanceDTO


class InputIssue(ApiModel):
    code: IssueCode
    discipline_id: str | None
    group_id: str | None
    record_id: str | None
    message: str


class MappingDTO(ApiModel):
    discipline_id: str
    course_record_ids: list[str]


class ScheduleCourseDTO(ApiModel):
    id: str
    file_id: str
    name: str
    location: str


class MappingCandidateDTO(ApiModel):
    discipline_id: str
    course_record_ids: list[str]
    match_kind: Literal["EXACT", "APPROXIMATE"]


class UnresolvedRecordDTO(ApiModel):
    id: str
    file_id: str
    discipline_id: str | None
    group_ids: list[str]
    location: str
    code: IssueCode
    message: str


class InputDTO(ApiModel):
    period: PeriodDTO
    plan_list_confirmed: bool
    readiness: Readiness
    files: list[FileDTO]
    disciplines: list[DisciplineDTO]
    groups: list[GroupDTO]
    lessons: list[LessonDTO]
    mappings: list[MappingDTO]
    schedule_courses: list[ScheduleCourseDTO]
    mapping_candidates: list[MappingCandidateDTO]
    unresolved_records: list[UnresolvedRecordDTO]
    issues: list[InputIssue]
