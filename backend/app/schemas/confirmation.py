"""Тіла запитів і відповідь підтвердження даних до аналізу (api.md §6; епік 2 §6).

Відповіді `PUT /groups/{id}/confirmation`, `PUT /disciplines/{id}/attendance`, `PATCH /disciplines/{id}` — `MutationDTO`
(schemas/common.py). Зайві поля відхиляються (`ApiModel`, `extra="forbid"`).
"""

from typing import Literal
from uuid import UUID

from pydantic import StrictBool, model_validator

from app.schemas.common import ApiModel, DisciplineType, MutationDTO, Semester
from app.schemas.input import InputIssue


class GroupConfirmationIn(ApiModel):
    # StrictBool: `1`, "yes" чи "true" не вважаються підтвердженням.
    confirmed: StrictBool


class AttendanceIn(ApiModel):
    value: Literal["REGULAR", "NO_SCHEDULED_CLASSES"]


class DisciplinePatchIn(ApiModel):
    """Непорожній patch без `null`: поле або відсутнє, або має значення (api.md §6).

    Типи полів не допускають `None`, тому явний `null` відхиляється валідацією типу; `None` лише позначає
    «поле не передано».
    """

    type: DisciplineType = None  # type: ignore[assignment]
    semester: Semester = None  # type: ignore[assignment]

    @model_validator(mode="after")
    def _not_empty(self) -> "DisciplinePatchIn":
        if not self.model_fields_set:
            raise ValueError("Patch не може бути порожнім.")
        return self


class PeriodConfirmationIn(ApiModel):
    file_id: UUID
    generation: int


class InputConfirmIn(ApiModel):
    confirm_plan_list: Literal[True]
    # Розкладів у першому зрізі немає; непорожній масив відхиляє сервіс (епік 2 §6.3).
    period_confirmations: list[PeriodConfirmationIn]


class InputConfirmedDTO(ApiModel):
    mutation: MutationDTO
    readiness: Literal["FULL", "PARTIAL"]
    included_discipline_ids: list[str]
    unaccounted_discipline_ids: list[str]
    unchecked_group_ids: list[str]
    issues: list[InputIssue]
