"""Базові типи схем API (api.md §1)."""

from datetime import datetime
from typing import Annotated, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Semester = Literal["AUTUMN", "SPRING", "SUMMER"]
DisciplineType = Literal["MANDATORY", "ELECTIVE_PROFESSIONAL", "ELECTIVE_FREE_CHOICE"]
LessonType = Literal["LECTURE", "PRACTICE"]
# Час заняття HH:mm у локальному часі розкладу.
Time = Annotated[str, Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class ApiModel(BaseModel):
    """camelCase у JSON; невідомі поля відхиляються."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class Meta(ApiModel):
    input_revision: int
    expires_at: datetime


T = TypeVar("T")


class Envelope(ApiModel, Generic[T]):
    data: T
    meta: Meta


class MutationDTO(ApiModel):
    changed: bool
    affected_entity_ids: list[str]
    result_reset: bool
