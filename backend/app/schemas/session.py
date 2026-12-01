"""DTO сесії (api.md §2–§3)."""

from typing import Literal

from pydantic import Field, StrictInt

from app.domain.period import MAX_WEEK_COUNT, MIN_WEEK_COUNT
from app.schemas.common import ApiModel, MutationDTO, Semester


class SessionCreateIn(ApiModel):
    semester: Semester
    week_count: StrictInt | None = Field(default=None, ge=MIN_WEEK_COUNT, le=MAX_WEEK_COUNT)


class SessionPatchIn(ApiModel):
    """`PATCH /session` змінює лише `weekCount` (api.md §2); семестр не змінюється."""

    week_count: StrictInt = Field(ge=MIN_WEEK_COUNT, le=MAX_WEEK_COUNT)


class PeriodDTO(ApiModel):
    semester: Semester
    week_count: int
    effective_week_count: int


class SessionPatchedDTO(ApiModel):
    period: PeriodDTO
    mutation: MutationDTO


class SessionCreatedDTO(ApiModel):
    session_id: str
    period: PeriodDTO


Readiness = Literal["EMPTY", "FULL", "PARTIAL"]
AnalysisState = Literal["NOT_STARTED", "NOT_CALCULATED", "RUNNING", "COMPLETED", "TIMED_OUT", "FAILED"]


class SessionStateDTO(ApiModel):
    period: PeriodDTO
    plan_list_confirmed: bool
    readiness: Readiness
    analysis_state: AnalysisState
