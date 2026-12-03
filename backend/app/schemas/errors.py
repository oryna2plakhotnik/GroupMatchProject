"""Єдина структура помилок (api.md §10)."""

from typing import Literal

from pydantic import BaseModel

DetailCode = Literal[
    "REQUIRED",
    "INVALID_TYPE",
    "INVALID_FORMAT",
    "OUT_OF_RANGE",
    "DUPLICATE",
    "INVALID_REFERENCE",
    "INCONSISTENT_VALUE",
    # Причини відмови `409 GROUP_INCOMPLETE` (api.md §6): прогалини групи за domain/effective.py.
    "NO_LESSONS",
    "UNPLACED_LESSON",
    "UNRESOLVED_DUPLICATE",
    "UNRESOLVED_RECORD",
]


class ErrorDetail(BaseModel):
    path: str
    code: DetailCode
    message: str


class ErrorObject(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail] = []


class ErrorResponse(BaseModel):
    error: ErrorObject
