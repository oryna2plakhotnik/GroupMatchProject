"""Тіла запитів виправлення ручних груп і занять (Епік 8, 8.1; api.md §6; data-model.md §7 GroupPatch, LessonPatch)."""

from typing import Any
from uuid import UUID

from pydantic import StrictInt, field_validator, model_validator
from pydantic.json_schema import SkipJsonSchema

from app.schemas.common import ApiModel, LessonType, Time


class GroupPatchIn(ApiModel):
    name: str


class LessonPatchIn(ApiModel):
    """LessonPatch: поля, яких немає в тілі, не змінюються; `room`, `teacher` і невідомі поля — 422.

    Явний `null` не допускається (поле або передається значенням, або відсутнє); порожній patch — 422.
    """

    # `SkipJsonSchema[None]`: у OpenAPI поле необов'язкове, але не nullable (сервер відхиляє явний null).
    discipline_id: UUID | SkipJsonSchema[None] = None
    type: LessonType | SkipJsonSchema[None] = None
    group_ids: list[UUID] | SkipJsonSchema[None] = None
    day: StrictInt | SkipJsonSchema[None] = None
    start_time: Time | SkipJsonSchema[None] = None
    end_time: Time | SkipJsonSchema[None] = None
    weeks: list[StrictInt] | SkipJsonSchema[None] = None

    @field_validator("*", mode="before")
    @classmethod
    def _no_explicit_null(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Поле не може бути null: не передавайте поле, щоб не змінювати його.")
        return value

    @model_validator(mode="after")
    def _not_empty(self) -> "LessonPatchIn":
        if not self.model_fields_set:
            raise ValueError("Patch не може бути порожнім.")
        return self
