"""Тіла й відповіді ручного додавання (api.md §6)."""

from typing import Literal
from uuid import UUID

from pydantic import StrictInt, field_validator

from app.schemas.common import ApiModel, DisciplineType, LessonType, MutationDTO, Time


class DisciplineCreateIn(ApiModel):
    """Відновлення пропущеного пункту ІНП (api.md §6): назву перевіряє сервіс; семестр — із сесії."""

    name: str
    type: DisciplineType | None
    confirmed_present_in_inp: Literal[True]

    @field_validator("confirmed_present_in_inp", mode="before")
    @classmethod
    def _only_boolean_true(cls, value: object) -> object:
        # `Literal[True]` пропускає `1` (1 == True); підтвердженням є лише булеве `true`.
        if not isinstance(value, bool):
            raise ValueError("Очікується булеве значення true.")
        return value


class DisciplineCreatedDTO(ApiModel):
    discipline_id: str
    mutation: MutationDTO


class GroupCreateIn(ApiModel):
    name: str


class GroupCreatedDTO(ApiModel):
    group_id: str
    mutation: MutationDTO


class LessonCreateIn(ApiModel):
    # Значення тижнів, порожність і належність груп перевіряє сервіс (епік §5.4).
    type: LessonType
    group_ids: list[UUID]
    # StrictInt: `true`, "3" і 3.0 не стають числом мовчки (api.md §6, POST lessons: `day: integer`, `weeks: Week[]`).
    day: StrictInt
    start_time: Time
    end_time: Time
    weeks: list[StrictInt]
    room: str | None = None
    teacher: str | None = None


class LessonCreatedDTO(ApiModel):
    lesson_id: str
    mutation: MutationDTO


class MappingIn(ApiModel):
    # Непорожність, повтори й належність курсів чинним розкладам сесії перевіряє сервіс (api.md §6).
    course_record_ids: list[UUID]
