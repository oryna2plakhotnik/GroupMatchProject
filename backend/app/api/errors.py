"""Перетворення будь-якої помилки на `{ "error": ErrorObject }` (api.md §10–§11).

Відхилені значення, stack trace, SQL і секрети у відповідь не потрапляють.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.services.errors import ApiError

logger = logging.getLogger(__name__)

_NO_STORE = {"Cache-Control": "no-store"}

_DETAIL_MESSAGES = {
    "REQUIRED": "Поле обов'язкове.",
    "INVALID_TYPE": "Неправильний тип значення.",
    "INVALID_FORMAT": "Неправильний формат значення.",
    "OUT_OF_RANGE": "Значення поза допустимими межами.",
    "INCONSISTENT_VALUE": "Значення не допускається.",
}

# Пари статус → (code, message) зі словника api.md §11, які можуть прийти з HTTPException (роутинг, Starlette).
_HTTP_ERRORS = {
    404: ("ROUTE_NOT_FOUND", "Невідомий API-шлях."),
    405: ("METHOD_NOT_ALLOWED", "Метод не підтримується для цього шляху."),
    413: ("PAYLOAD_TOO_LARGE", "Запит завеликий."),
    415: ("UNSUPPORTED_MEDIA_TYPE", "Неправильний Content-Type."),
}


def error_response(status: int, code: str, message: str, details: list[dict[str, Any]] | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message, "details": details or []}},
        headers=_NO_STORE,
    )


def _pointer(loc: tuple[Any, ...]) -> str:
    source, *rest = loc if loc else ("body",)
    parts = [str(p).replace("~", "~0").replace("/", "~1") for p in rest]
    if source == "header":
        parts = ["headers", *parts]
    elif source in ("query", "path"):
        parts = [str(source), *parts]
    return "/" + "/".join(parts)


def _detail_code(error_type: str) -> str:
    if error_type == "missing":
        return "REQUIRED"
    if error_type == "extra_forbidden":
        return "INCONSISTENT_VALUE"
    if error_type.startswith(("greater_than", "less_than")) or error_type in (
        "too_short",
        "too_long",
        "string_too_long",
        "string_too_short",
    ):
        return "OUT_OF_RANGE"
    if error_type.endswith(("_type", "_parsing")) and error_type not in ("uuid_parsing", "uuid_type"):
        return "INVALID_TYPE"
    return "INVALID_FORMAT"


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error_handler(_: Request, exc: ApiError) -> JSONResponse:
        return error_response(exc.status, exc.code, exc.message, [d.model_dump() for d in exc.details])

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        errors = exc.errors()
        if any(e.get("type") == "json_invalid" for e in errors):
            return error_response(400, "INVALID_JSON", "Некоректний JSON.")
        details = []
        for e in errors:
            code = _detail_code(str(e.get("type", "")))
            details.append({"path": _pointer(tuple(e.get("loc", ()))), "code": code, "message": _DETAIL_MESSAGES[code]})
        return error_response(422, "VALIDATION_FAILED", "Перевірте введені дані.", details)

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        known = _HTTP_ERRORS.get(exc.status_code)
        if known is not None:
            return error_response(exc.status_code, *known)
        if exc.status_code < 500:
            # Невідомий 4xx: пара «статус + код» береться зі словника (api.md §11), а не вигадується.
            return error_response(422, "VALIDATION_FAILED", "Некоректний запит.")
        logger.error("HTTP-помилка %s", exc.status_code)
        return error_response(500, "INTERNAL_ERROR", "Не вдалося виконати операцію.")

    @app.exception_handler(Exception)
    async def unexpected_handler(_: Request, exc: Exception) -> JSONResponse:
        # Лише тип: текст винятку може містити SQL, параметри запиту чи дані документа.
        logger.error("Непередбачена помилка: %s", type(exc).__name__)
        return error_response(500, "INTERNAL_ERROR", "Не вдалося виконати операцію.")
