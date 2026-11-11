"""Спільне для роутерів: заголовки сесії й ревізії, конверт відповіді (api.md §1)."""

from typing import Annotated, Any

from fastapi import Header, Response

from app.schemas.common import Meta
from app.schemas.errors import ErrorResponse

SessionHeader = Annotated[str | None, Header(alias="X-Session-ID")]
IfMatchHeader = Annotated[str | None, Header(alias="If-Match")]

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    "default": {"model": ErrorResponse, "description": "ErrorObject (api.md §10)"}
}


def envelope(response: Response, data: Any, meta: Meta) -> dict[str, Any]:
    """`{data, meta}` і `ETag: "input-<revision>"` для успішної сесійної відповіді."""
    response.headers["ETag"] = f'"input-{meta.input_revision}"'
    return {"data": data, "meta": meta}
