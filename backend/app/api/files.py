"""Файли ІНП і розкладів: multipart читається тут, правила обробки — у services.files (api.md §5)."""

import hashlib
import re
from collections.abc import AsyncGenerator

from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope
from app.schemas.files import FileReplacedDTO, FilesUploadedDTO, ReplacementImpactDTO
from app.services import files
from app.services.errors import ApiError

router = APIRouter(responses=ERROR_RESPONSES)

MAX_REQUEST_BYTES = 50 * 1024 * 1024  # overview.md §8
MAX_FILES_PER_REQUEST = 10
MAX_FIELDS_PER_REQUEST = 5  # manifest / expectedGeneration / acceptDependentChangesLoss із запасом
_READ_CHUNK = 1024 * 1024
_UNSIGNED_INTEGER = re.compile(r"[0-9]+")

_MULTIPART_BODY = {
    "requestBody": {
        "required": True,
        "content": {"multipart/form-data": {"schema": {"type": "object", "additionalProperties": True}}},
    }
}


class _LimitedRequest(Request):
    """Запит, що рахує фактично прочитані байти потоку (ліміт не залежить від Content-Length)."""

    async def stream(self) -> AsyncGenerator[bytes, None]:
        total = 0
        async for chunk in super().stream():
            total += len(chunk)
            if total > MAX_REQUEST_BYTES:
                raise ApiError(413, "PAYLOAD_TOO_LARGE", "Запит завеликий.")
            yield chunk


async def _read_upload(value: UploadFile) -> files.UploadedFile:
    """Читає файл шматками: вміст одного файлу в пам'яті не перевищує 10 MiB, хеш і розмір рахуються по потоку.

    Усі частини запиту читаються в пам'ять, тож разом вони можуть займати до 50 МіБ (ліміт запиту).
    """
    digest = hashlib.sha256()
    kept = bytearray()
    size = 0
    head = b""
    while chunk := await value.read(_READ_CHUNK):
        if not head:
            head = chunk[:64]
        size += len(chunk)
        digest.update(chunk)
        if size <= files.MAX_FILE_BYTES:
            kept += chunk
        elif kept:
            kept.clear()  # завеликий файл: вміст не потрібен, лишаються лише розмір і хеш
    return files.UploadedFile(content=bytes(kept), size=size, content_hash=digest.hexdigest(), head=head)


async def _read_multipart(request: Request) -> tuple[dict[str, str], dict[str, files.UploadedFile]]:
    if not request.headers.get("content-type", "").startswith("multipart/form-data"):
        raise ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Очікується multipart/form-data.")
    declared = request.headers.get("content-length")
    # Лише ASCII-цифри: `str.isdigit()` пропускає `²`, а `int()` на них кидає ValueError (#159).
    if declared and _UNSIGNED_INTEGER.fullmatch(declared) and int(declared) > MAX_REQUEST_BYTES:
        raise ApiError(413, "PAYLOAD_TOO_LARGE", "Запит завеликий.")
    limited = _LimitedRequest(request.scope, request.receive)
    try:
        form = await limited.form(max_files=MAX_FILES_PER_REQUEST, max_fields=MAX_FIELDS_PER_REQUEST)
    except ApiError:
        raise
    except StarletteHTTPException as exc:
        # Starlette повідомляє про перевищення кількості частин як HTTP 400 з текстовою причиною.
        # Увага: перевірка залежить від тексту повідомлення Starlette; після оновлення Starlette її треба переглянути.
        if str(exc.detail).startswith("Too many files"):
            raise ApiError(413, "PAYLOAD_TOO_LARGE", "Забагато файлів в одному запиті.") from None
        raise ApiError(400, "INVALID_MULTIPART", "Некоректний запит із файлами.") from None
    except Exception:  # noqa: BLE001 — Starlette для зіпсованого multipart кидає різні типи; усі стають єдиним ApiError 400.
        raise ApiError(400, "INVALID_MULTIPART", "Некоректний запит із файлами.") from None
    fields: dict[str, str] = {}
    parts: dict[str, files.UploadedFile] = {}
    try:
        for key, value in form.multi_items():
            if key in fields or key in parts:
                raise ApiError(400, "INVALID_MULTIPART", "Поле передано двічі.")
            if isinstance(value, UploadFile):
                parts[key] = await _read_upload(value)
            else:
                fields[key] = value
    finally:
        # Тимчасові файли закриваються явно навіть за помилки (епік §5.2).
        await form.close()
    return fields, parts


@router.post(
    "/files",
    response_model=Envelope[FilesUploadedDTO],
    summary="Додавання файлів (ІНП і розклади)",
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
    summary="Заміна файлу (ІНП або розклад); для опрацьованого файлу з підтвердженням втрати правок",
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


@router.get(
    "/files/{file_id}/replacement-impact",
    response_model=Envelope[ReplacementImpactDTO],
    summary="Наслідки заміни файлу: залежні правки, ручні сутності, зіставлення",
)
async def replacement_impact(
    file_id: str,
    response: Response,
    x_session_id: SessionHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = await run_in_threadpool(files.replacement_impact, db, x_session_id, file_id)
    return envelope(response, data, meta)
