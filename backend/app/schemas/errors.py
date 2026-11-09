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
