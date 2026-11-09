"""Файли ІНП: multipart читається тут, правила обробки — у services.files (api.md §5)."""

from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session
from starlette.datastructures import UploadFile

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope
from app.schemas.files import FileReplacedDTO, FilesUploadedDTO
from app.services import files
from app.services.errors import ApiError

router = APIRouter(responses=ERROR_RESPONSES)

MAX_REQUEST_BYTES = 50 * 1024 * 1024  # overview.md §8
MAX_FILES_PER_REQUEST = 10

_MULTIPART_BODY = {
    "requestBody": {
        "required": True,
        "content": {"multipart/form-data": {"schema": {"type": "object", "additionalProperties": True}}},
    }
}


async def _read_multipart(request: Request) -> tuple[dict[str, str], dict[str, bytes]]:
    if not request.headers.get("content-type", "").startswith("multipart/form-data"):
        raise ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Очікується multipart/form-data.")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_REQUEST_BYTES:
        raise ApiError(413, "PAYLOAD_TOO_LARGE", "Запит завеликий.")
    try:
        form = await request.form(max_files=1000, max_fields=100)
    except Exception:  # noqa: BLE001 — Starlette для зіпсованого multipart кидає різні типи; усі стають єдиним ApiError 400.
        raise ApiError(400, "INVALID_MULTIPART", "Некоректний запит із файлами.") from None
    fields: dict[str, str] = {}
    parts: dict[str, bytes] = {}
    try:
        for key, value in form.multi_items():
            if key in fields or key in parts:
                raise ApiError(400, "INVALID_MULTIPART", "Поле передано двічі.")
            if isinstance(value, UploadFile):
                parts[key] = await value.read()
            else:
                fields[key] = value
    finally:
        # Тимчасові файли закриваються явно навіть за помилки (епік §5.2).
        await form.close()
    if len(parts) > MAX_FILES_PER_REQUEST:
        raise ApiError(413, "PAYLOAD_TOO_LARGE", "Забагато файлів в одному запиті.")
    return fields, parts


@router.post(
    "/files",
    response_model=Envelope[FilesUploadedDTO],
    summary="Додавання файлів (у першому епіку — лише ІНП)",
    openapi_extra=_MULTIPART_BODY,
)
async def upload_files(
    request: Request,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    fields, parts = await _read_multipart(request)
    if set(fields) - {"manifest"}:
        raise ApiError(400, "INVALID_MULTIPART", "Невідоме поле запиту.")
    data, meta = await run_in_threadpool(files.upload_files, db, x_session_id, if_match, fields.get("manifest"), parts)
    return envelope(response, data, meta)


@router.put(
    "/files/{file_id}",
    response_model=Envelope[FileReplacedDTO],
    summary="Заміна файлу (у першому епіку — лише ІНП у стані FAILED)",
    openapi_extra=_MULTIPART_BODY,
)
async def replace_file(
    file_id: str,
    request: Request,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    fields, parts = await _read_multipart(request)
    if set(fields) - {"expectedGeneration", "acceptDependentChangesLoss"} or set(parts) - {"file"}:
        raise ApiError(400, "INVALID_MULTIPART", "Невідоме поле запиту.")
    data, meta = await run_in_threadpool(
        files.replace_file,
        db,
        x_session_id,
        if_match,
        file_id,
        fields.get("expectedGeneration"),
        fields.get("acceptDependentChangesLoss"),
        parts.get("file"),
    )
    return envelope(response, data, meta)
