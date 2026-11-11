"""Помилки рівня застосунку з кодами словника api.md §11.

Сервіси кидають ApiError; шар api перетворює її на `{ "error": ErrorObject }` (api.md §10).
"""

from app.schemas.errors import ErrorDetail


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details: list[ErrorDetail] | None = None):
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message
        self.details = details or []


def not_found() -> ApiError:
    return ApiError(404, "RESOURCE_NOT_FOUND", "Запис не знайдено.")


def validation_failed(details: list[ErrorDetail], message: str = "Перевірте введені дані.") -> ApiError:
    return ApiError(422, "VALIDATION_FAILED", message, details)


def detail(path: str, code: str, message: str) -> ErrorDetail:
    return ErrorDetail(path=path, code=code, message=message)  # type: ignore[arg-type]
