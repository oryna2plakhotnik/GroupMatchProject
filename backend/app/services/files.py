"""Імпорт ІНП: POST /files, PUT /files/{id} (api.md §5; епік §5.2).

Оригінал обробляється лише в пам'яті (усі частини запиту — разом до 50 МіБ,
один файл — до 10 MiB) і не зберігається; зберігаються SHA-256, нейтральне ім'я та знімок.
Розбір виконується поза транзакцією, запис — у короткій транзакції з перевіркою ревізії.
"""

import json
import uuid
from dataclasses import dataclass
from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.db.models import SessionRow, SourceFileRow
from app.parsers.inp import InpParseError, is_pdf, parse_inp
from app.repositories.files import add_file, get_file, list_files
from app.schemas.common import Meta, MutationDTO
from app.schemas.files import (
    DuplicateWarningDTO,
    FileAlreadyPresentItem,
    FileCreatedItem,
    FileReplacedDTO,
    FilesUploadedDTO,
    ManifestItem,
)
from app.services.access import (
    Mutation,
    load_active,
    now,
    parse_session_id,
    require_if_match,
    run_mutation,
)
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import file_dto

MAX_FILE_BYTES = 10 * 1024 * 1024
INP_FILENAME = "ІНП.pdf"  # нейтральне ім'я: назва файлу може містити ПІБ (епік §5.2)

# Повідомлення студенту для FileDTO.error (епік §5.2).
FILE_ERROR_MESSAGES = {
    "UNSUPPORTED_FILE_FORMAT": "Формат не підтримується. Завантажте ІНП у форматі PDF.",
    "PDF_TEXT_LAYER_MISSING": "У PDF немає текстового шару. Завантажте текстовий PDF з САЗ, а не скан.",
    "FILE_OPEN_FAILED": "Файл не вдається відкрити.",
    "FILE_PARSE_FAILED": "Структуру таблиці не розпізнано.",
    "IMPORT_LIMIT_EXCEEDED": "Забагато записів у файлі.",
    "PAYLOAD_TOO_LARGE": "Файл завеликий (понад 10 МБ).",
}
FILE_ERROR_STATUS = {
    "UNSUPPORTED_FILE_FORMAT": 415,
    "PAYLOAD_TOO_LARGE": 413,
    "PDF_TEXT_LAYER_MISSING": 422,
    "FILE_PARSE_FAILED": 422,
    "IMPORT_LIMIT_EXCEEDED": 422,
}


@dataclass(frozen=True)
class UploadedFile:
    """Прочитаний файл запиту. Для файлу понад ліміт `content` порожній: розмір і хеш пораховані по потоку."""

    content: bytes
    size: int
    content_hash: str
    head: bytes = b""  # початок файлу для визначення формату за сигнатурою

    @property
    def oversized(self) -> bool:
        return self.size > MAX_FILE_BYTES


@dataclass
class ParsedFile:
    content_hash: str
    format: str
    status: str
    payload: dict[str, Any] | None
    warnings: list[dict[str, Any]]
    error: dict[str, Any] | None


def _invalid_multipart(message: str = "Некоректний запит із файлами.") -> ApiError:
    return ApiError(400, "INVALID_MULTIPART", message)


def _error_object(code: str, reason: str | None = None) -> dict[str, Any]:
    return {"code": code, "message": FILE_ERROR_MESSAGES[reason or code], "details": []}


def _missing_field_warnings(payload: dict[str, Any]) -> list[dict[str, Any]]:
    warnings = []
    for record in payload["disciplines"]:
        missing = [label for name, label in (("semester", "семестр"), ("type", "тип")) if record[name] is None]
        if missing:
            labels = ", ".join(missing)
            warnings.append(
                {
                    "code": "MISSING_FIELD",
                    "message": f"Не визначено: {labels}. Уточніть на кроці перевірки.",
                    "recordIds": [record["id"]],
                    "location": record["sourceLocation"],
                }
            )
    return warnings


def parse_inp_file(upload: UploadedFile) -> ParsedFile:
    content = upload.content
    content_hash = upload.content_hash
    if upload.oversized:
        file_format = "PDF" if is_pdf(upload.head) else "OTHER"
        return ParsedFile(content_hash, file_format, "FAILED", None, [], _error_object("PAYLOAD_TOO_LARGE"))
    file_format = "PDF" if is_pdf(content) else "OTHER"
    try:
        payload = parse_inp(content)
    except InpParseError as exc:
        return ParsedFile(content_hash, file_format, "FAILED", None, [], _error_object(exc.code, exc.reason))
    warnings = _missing_field_warnings(payload)
    status = "PROCESSED_WITH_WARNINGS" if warnings else "PROCESSED"
    return ParsedFile(content_hash, file_format, status, payload, warnings, None)


def _read_manifest(manifest_raw: str | None, parts: dict[str, UploadedFile]) -> list[ManifestItem]:
    if manifest_raw is None:
        raise _invalid_multipart("Не передано manifest.")
    try:
        raw_items = json.loads(manifest_raw)
        if not isinstance(raw_items, list) or not raw_items:
            raise ValueError("manifest має бути непорожнім масивом")
        items = [ManifestItem.model_validate(item) for item in raw_items]
        for item in items:
            uuid.UUID(item.client_file_id)
    except (ValueError, ValidationError):
        raise _invalid_multipart("Некоректний manifest.") from None
    expected_parts = {f"file_{item.client_file_id}" for item in items}
    if len(expected_parts) != len(items) or expected_parts != set(parts):
        raise _invalid_multipart("Файли не відповідають manifest.")
    return items


def _check_session_and_revision(db: Session, session_id: uuid.UUID, raw_if_match: str | None) -> SessionRow:
    """Порядок api.md §2: сесія (404/410) → ревізія (428/412). Остаточна перевірка ревізії — у run_mutation."""
    row = load_active(db, session_id)
    expected = require_if_match(raw_if_match)
    if row.input_revision != expected:
        raise ApiError(412, "INPUT_REVISION_MISMATCH", "Дані змінилися. Оновіть сторінку.")
    return row


def upload_files(
    db: Session,
    raw_session_id: str | None,
    raw_if_match: str | None,
    manifest_raw: str | None,
    parts: dict[str, UploadedFile],
) -> tuple[FilesUploadedDTO, Meta]:
    session_id = parse_session_id(raw_session_id)
    # Сесія й ревізія — до форми запиту й розбору (api.md §2), щоб недоступна сесія давала 404/410.
    with db.begin():
        _check_session_and_revision(db, session_id, raw_if_match)
    items = _read_manifest(manifest_raw, parts)

    schedule_details = [
        detail(f"/manifest/{i}/sourceType", "INCONSISTENT_VALUE", "Розклади поки не підтримуються.")
        for i, item in enumerate(items)
        if item.source_type == "SCHEDULE"
    ]
    if schedule_details:
        raise validation_failed(schedule_details, "Розклади поки не підтримуються. Додайте лише ІНП.")
    if len(items) > 1:
        raise ApiError(409, "FILE_SLOT_EXISTS", "У сесії може бути лише один ІНП.")

    item = items[0]
    content = parts[f"file_{item.client_file_id}"]
    parsed = parse_inp_file(content)

    def action(row: SessionRow) -> Mutation:
        existing = [f for f in list_files(db, row.id) if f.source_type == "INP"]
        duplicate = next((f for f in existing if f.content_hash == parsed.content_hash), None)
        if duplicate is not None:
            result = FileAlreadyPresentItem(
                client_file_id=item.client_file_id,
                outcome="ALREADY_PRESENT",
                existing_file_id=str(duplicate.id),
                warning=DuplicateWarningDTO(code="DUPLICATE_FILE", message="Цей файл уже додано."),
            )
            return Mutation(value=result, changed=False, affected_ids=[])
        if existing:
            raise ApiError(409, "FILE_SLOT_EXISTS", "ІНП уже додано. Замініть його, якщо потрібно.")
        file_row = SourceFileRow(
            id=uuid.uuid4(),
            session_id=row.id,
            source_type="INP",
            slot_number=1,
            filename=INP_FILENAME,
            format=parsed.format,
            generation=1,
            content_hash=parsed.content_hash,
            status=parsed.status,
            payload=parsed.payload,
            warnings=parsed.warnings,
            error=parsed.error,
        )
        add_file(db, file_row)
        db.flush()
        created = FileCreatedItem(client_file_id=item.client_file_id, outcome="CREATED", file=file_dto(file_row))
        # FAILED-файл займає слот, але не змінює вхід і ревізію (api.md §5 «Атомарність»).
        return Mutation(value=created, changed=parsed.status != "FAILED", affected_ids=[str(file_row.id)])

    mutation, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return FilesUploadedDTO(items=[mutation.value], input_changed=mutation.changed), response_meta  # type: ignore[list-item]


def replace_file(
    db: Session,
    raw_session_id: str | None,
    raw_if_match: str | None,
    raw_file_id: str,
    raw_expected_generation: str | None,
    raw_accept_loss: str | None,
    content: UploadedFile | None,
) -> tuple[FileReplacedDTO, Meta]:
    session_id = parse_session_id(raw_session_id)
    with db.begin():
        _check_session_and_revision(db, session_id, raw_if_match)
    if content is None or raw_expected_generation is None or raw_accept_loss not in ("true", "false"):
        raise _invalid_multipart()
    try:
        expected_generation = int(raw_expected_generation)
        file_id = uuid.UUID(raw_file_id)
    except ValueError:
        raise _invalid_multipart() from None

    def check(row: SessionRow) -> SourceFileRow:
        file_row = get_file(db, row.id, file_id)
        if file_row is None:
            raise not_found()
        if file_row.generation != expected_generation:
            raise ApiError(409, "FILE_GENERATION_CONFLICT", "Файл уже змінено. Оновіть сторінку.")
        if file_row.status != "FAILED":
            # Заміна опрацьованого ІНП у першому епіку не реалізована (епік §4, рішення 7).
            raise validation_failed(
                [detail("/file", "INCONSISTENT_VALUE", "Замінити можна лише файл, який не вдалося опрацювати.")],
                "Заміна опрацьованого ІНП поки не підтримується.",
            )
        return file_row

    with db.begin():
        check(load_active(db, session_id))

    parsed = parse_inp_file(content)
    if parsed.error is not None:
        code = parsed.error["code"]
        raise ApiError(FILE_ERROR_STATUS[code], code, parsed.error["message"])

    def action(row: SessionRow) -> Mutation:
        file_row = check(row)
        file_row.format = parsed.format
        file_row.content_hash = parsed.content_hash
        file_row.status = parsed.status
        file_row.payload = parsed.payload
        file_row.warnings = parsed.warnings
        file_row.error = None
        file_row.generation += 1
        file_row.updated_at = now()
        db.flush()
        return Mutation(value=file_dto(file_row), changed=True, affected_ids=[str(file_row.id)])

    mutation, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return (
        FileReplacedDTO(
            file=mutation.value,  # type: ignore[arg-type]
            # У FAILED-файлу немає записів, тож залежних правок не буває.
            removed_dependent_changes={
                "edit_count": 0,
                "manual_entity_ids": [],
                "mapping_discipline_ids": [],
                "duplicate_decision_count": 0,
            },
            mutation=MutationDTO(changed=True, affected_entity_ids=mutation.affected_ids, result_reset=False),
        ),
        response_meta,
    )
