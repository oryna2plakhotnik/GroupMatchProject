"""Імпорт ІНП і розкладів: POST /files, PUT /files/{id} (api.md §5; епіки першого сценарію §5.2 і 4 §6.3).

Оригінал обробляється лише в пам'яті (усі частини запиту — разом до 50 МіБ,
один файл — до 10 MiB) і не зберігається; зберігаються SHA-256, нейтральне ім'я та знімок.
Розбір виконується поза транзакцією, запис — у короткій транзакції з перевіркою ревізії.
"""

import json
import logging
import re
import uuid
from dataclasses import dataclass
from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.db.models import SessionRow, SourceFileRow
from app.domain.replacement import ReplacementPlan, apply_replacement, plan_replacement
from app.parsers.inp import InpParseError, is_pdf, parse_inp
from app.parsers.schedule_common import (
    MAX_GROUP_RECORDS,
    MAX_LESSON_RECORDS,
    ScheduleParseError,
    detect_schedule_format,
)
from app.parsers.schedule_docx import parse_schedule_docx
from app.parsers.schedule_xlsx import parse_schedule_xlsx
from app.repositories.files import add_file, get_file, list_files
from app.schemas.common import Meta, MutationDTO
from app.schemas.files import (
    DuplicateWarningDTO,
    FileAlreadyPresentItem,
    FileCreatedItem,
    FileReplacedDTO,
    FilesUploadedDTO,
    ManifestItem,
    RemovedDependentChangesDTO,
    ReplacementImpactDTO,
)
from app.services.access import (
    Mutation,
    load_active,
    now,
    parse_session_id,
    require_if_match,
    run_mutation,
    run_read,
)
from app.services.errors import ApiError, detail, not_found, validation_failed
from app.services.input import file_dto, load_input, save_changes

logger = logging.getLogger(__name__)

MAX_FILE_BYTES = 10 * 1024 * 1024
SCHEDULE_SLOTS = 20  # data-model.md §3: слоти розкладів 1..20
INP_FILENAME = "ІНП.pdf"  # нейтральне ім'я: назва файлу може містити ПІБ (епік §5.2)
ACTIVE_STATUSES = ("PROCESSED", "PROCESSED_WITH_WARNINGS")

# Спільні тексти для ІНП і розкладів.
_OPEN_FAILED = "Файл не вдається відкрити."
_STRUCTURE_NOT_RECOGNISED = "Структуру таблиці не розпізнано."

# Повідомлення студенту для FileDTO.error (епік §5.2).
FILE_ERROR_MESSAGES = {
    "UNSUPPORTED_FILE_FORMAT": "Формат не підтримується. Завантажте ІНП у форматі PDF.",
    "PDF_TEXT_LAYER_MISSING": "У PDF немає текстового шару. Завантажте текстовий PDF з САЗ, а не скан.",
    "FILE_OPEN_FAILED": _OPEN_FAILED,
    "FILE_PARSE_FAILED": _STRUCTURE_NOT_RECOGNISED,
    "IMPORT_LIMIT_EXCEEDED": "Забагато записів у файлі.",
    "PAYLOAD_TOO_LARGE": "Файл завеликий (понад 10 МБ).",
}
# Повідомлення для розкладів (епік 4 §6.3). Ключі — код або `reason` парсера; причина без власного запису
# отримує текст свого коду. Тест `test_schedule_file_parsing` перевіряє, що кожна причина парсера має зрозумілий
# студентові текст із цього набору.
SCHEDULE_ERROR_MESSAGES = {
    "UNSUPPORTED_FILE_FORMAT": "Формат не підтримується. Завантажте розклад у форматі XLSX або DOCX.",
    "FILE_PARSE_FAILED": _STRUCTURE_NOT_RECOGNISED,
    "FILE_OPEN_FAILED": _OPEN_FAILED,
    "XML_ENTITIES": _OPEN_FAILED,
    "INVALID_MERGE": _OPEN_FAILED,
    "HORIZONTAL_MERGE": _STRUCTURE_NOT_RECOGNISED,
    "TEMPLATE_NOT_RECOGNISED": _STRUCTURE_NOT_RECOGNISED,
    "NO_LESSON_ROWS": _STRUCTURE_NOT_RECOGNISED,
    "IMPORT_LIMIT_EXCEEDED": "Забагато даних у файлі.",
    "FILE_PERIOD_MISMATCH": "Семестр розкладу не збігається із семестром сесії.",
    "PAYLOAD_TOO_LARGE": FILE_ERROR_MESSAGES["PAYLOAD_TOO_LARGE"],
}
FILE_ERROR_STATUS = {
    "UNSUPPORTED_FILE_FORMAT": 415,
    "PAYLOAD_TOO_LARGE": 413,
    "PDF_TEXT_LAYER_MISSING": 422,
    "FILE_PARSE_FAILED": 422,
    "IMPORT_LIMIT_EXCEEDED": 422,
    "FILE_PERIOD_MISMATCH": 422,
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


# Лише ASCII-цифри: `int()` приймав би ще пробіли, знак, `_` і нелатинські цифри (`\d` теж не підходить).
_UNSIGNED_INTEGER = re.compile(r"[0-9]+")


def error_object(code: str, reason: str | None = None, source_type: str = "INP") -> dict[str, Any]:
    if source_type == "SCHEDULE":
        message = SCHEDULE_ERROR_MESSAGES.get(reason or "") or SCHEDULE_ERROR_MESSAGES[code]
    else:
        message = FILE_ERROR_MESSAGES[reason or code]
    return {"code": code, "message": message, "details": []}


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
        return ParsedFile(content_hash, file_format, "FAILED", None, [], error_object("PAYLOAD_TOO_LARGE"))
    file_format = "PDF" if is_pdf(content) else "OTHER"
    try:
        payload = parse_inp(content)
    except InpParseError as exc:
        return ParsedFile(content_hash, file_format, "FAILED", None, [], error_object(exc.code, exc.reason))
    warnings = _missing_field_warnings(payload)
    status = "PROCESSED_WITH_WARNINGS" if warnings else "PROCESSED"
    return ParsedFile(content_hash, file_format, status, payload, warnings, None)


def parse_schedule_file(upload: UploadedFile, session_semester: str) -> ParsedFile:
    """Розбір розкладу: формат за вмістом, шаблон, семестр. Не звертається до БД і не логує вміст файлу."""
    content_hash = upload.content_hash
    if upload.oversized:
        return ParsedFile(
            content_hash, "OTHER", "FAILED", None, [], error_object("PAYLOAD_TOO_LARGE", None, "SCHEDULE")
        )
    file_format = detect_schedule_format(upload.content)

    def failed(code: str, reason: str | None = None) -> ParsedFile:
        return ParsedFile(content_hash, file_format, "FAILED", None, [], error_object(code, reason, "SCHEDULE"))

    parse_schedule = parse_schedule_docx if file_format == "DOCX" else parse_schedule_xlsx
    try:
        payload, warnings = parse_schedule(upload.content)
    except ScheduleParseError as exc:
        return failed(exc.code, exc.reason)
    except Exception as exc:  # noqa: BLE001 — збій парсера на одному файлі не має зривати весь пакет (api.md §5)
        # Лише тип винятку: текст може містити фрагменти документа. Без запису справжня помилка парсера лишилася б
        # непомітною: файл тихо стає FAILED і займає слот.
        logger.error("Збій парсера розкладу: %s", type(exc).__name__)
        return failed("FILE_PARSE_FAILED", "FILE_OPEN_FAILED")
    semester = payload["periodEvidence"]["semester"]
    if semester is not None and semester != session_semester:
        return failed("FILE_PERIOD_MISMATCH")
    status = "PROCESSED_WITH_WARNINGS" if warnings else "PROCESSED"
    return ParsedFile(content_hash, file_format, status, payload, warnings, None)


def allocate_schedule_slots(used: set[int], count: int) -> list[int] | None:
    """Найменші вільні слоти розкладів 1..20 або None, якщо їх бракує (api.md §5: 409 FILE_LIMIT_EXCEEDED)."""
    free = [number for number in range(1, SCHEDULE_SLOTS + 1) if number not in used]
    return free[:count] if len(free) >= count else None


def schedule_filename(slot: int, file_format: str) -> str:
    """Нейтральне ім'я за слотом і форматом: оригінальна назва може містити ПІБ (епік 4 §6.3)."""
    extension = {"XLSX": ".xlsx", "DOCX": ".docx"}.get(file_format, "")
    return f"Розклад {slot}{extension}"


def exceeds_record_limits(active_payloads: list[dict[str, Any]], payload: dict[str, Any]) -> bool:
    """Чи перевищить файл сумарні ліміти записів у всіх розкладах (overview.md §8)."""
    groups = sum(len(p["groups"]) for p in active_payloads) + len(payload["groups"])
    lessons = sum(len(p["lessons"]) for p in active_payloads) + len(payload["lessons"])
    return groups > MAX_GROUP_RECORDS or lessons > MAX_LESSON_RECORDS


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


def _limit_failure(parsed: ParsedFile) -> ParsedFile:
    return ParsedFile(
        parsed.content_hash,
        parsed.format,
        "FAILED",
        None,
        [],
        error_object("IMPORT_LIMIT_EXCEEDED", None, "SCHEDULE"),
    )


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
        session_semester = _check_session_and_revision(db, session_id, raw_if_match).semester
    items = _read_manifest(manifest_raw, parts)

    if sum(1 for item in items if item.source_type == "INP") > 1:
        raise ApiError(409, "FILE_SLOT_EXISTS", "У сесії може бути лише один ІНП.")

    # Розбір — поза транзакцією (api.md §5 «Атомарність»).
    parsed_items: list[tuple[ManifestItem, ParsedFile]] = []
    for item in items:
        upload = parts[f"file_{item.client_file_id}"]
        if item.source_type == "INP":
            parsed_items.append((item, parse_inp_file(upload)))
        else:
            parsed_items.append((item, parse_schedule_file(upload, session_semester)))

    def action(row: SessionRow) -> Mutation:
        existing = list_files(db, row.id)
        known = {(f.source_type, f.content_hash): str(f.id) for f in existing}
        has_inp = any(f.source_type == "INP" for f in existing)

        # Крок 1: що з кожним файлом — повтор чи новий; слоти розподіляються на весь запит.
        plan: list[tuple[ManifestItem, ParsedFile, str | None, uuid.UUID]] = []
        for item, parsed in parsed_items:
            duplicate_of = known.get((item.source_type, parsed.content_hash))
            file_id = uuid.uuid4()
            if duplicate_of is None:
                if item.source_type == "INP" and has_inp:
                    raise ApiError(409, "FILE_SLOT_EXISTS", "ІНП уже додано. Замініть його, якщо потрібно.")
                known[(item.source_type, parsed.content_hash)] = str(file_id)
            plan.append((item, parsed, duplicate_of, file_id))
        new_schedules = sum(
            1 for item, _, duplicate_of, _ in plan if item.source_type == "SCHEDULE" and not duplicate_of
        )
        slots = allocate_schedule_slots({f.slot_number for f in existing if f.source_type == "SCHEDULE"}, new_schedules)
        if slots is None:
            raise ApiError(409, "FILE_LIMIT_EXCEEDED", "Немає вільних слотів: можна додати до 20 розкладів.")
        free_slots = iter(slots)

        # Крок 2: запис. Файл, що перевищує сумарні ліміти записів, стає FAILED (епік 4 §6.3).
        active_payloads = [
            f.payload
            for f in existing
            if f.source_type == "SCHEDULE" and f.status in ACTIVE_STATUSES and f.payload is not None
        ]
        results: list[FileCreatedItem | FileAlreadyPresentItem] = []
        created_ids: list[str] = []
        changed = False
        for item, parsed, duplicate_of, file_id in plan:
            if duplicate_of is not None:
                results.append(
                    FileAlreadyPresentItem(
                        client_file_id=item.client_file_id,
                        outcome="ALREADY_PRESENT",
                        existing_file_id=duplicate_of,
                        warning=DuplicateWarningDTO(code="DUPLICATE_FILE", message="Цей файл уже додано."),
                    )
                )
                continue
            if item.source_type == "SCHEDULE":
                slot = next(free_slots)
                if parsed.payload is not None and exceeds_record_limits(active_payloads, parsed.payload):
                    parsed = _limit_failure(parsed)
                if parsed.payload is not None:
                    active_payloads.append(parsed.payload)
                filename = schedule_filename(slot, parsed.format)
            else:
                slot, filename = 1, INP_FILENAME
            file_row = SourceFileRow(
                id=file_id,
                session_id=row.id,
                source_type=item.source_type,
                slot_number=slot,
                filename=filename,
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
            results.append(
                FileCreatedItem(
                    client_file_id=item.client_file_id, outcome="CREATED", file=file_dto(file_row, row.semester)
                )
            )
            created_ids.append(str(file_row.id))
            # FAILED-файл займає слот, але не змінює вхід і ревізію (api.md §5 «Атомарність»).
            changed = changed or parsed.status != "FAILED"
        return Mutation(value=results, changed=changed, affected_ids=created_ids)

    mutation, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return FilesUploadedDTO(items=mutation.value, input_changed=mutation.changed), response_meta  # type: ignore[arg-type]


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
    if _UNSIGNED_INTEGER.fullmatch(raw_expected_generation) is None:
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
        return file_row

    with db.begin():
        locked = load_active(db, session_id)
        source_type, session_semester = check(locked).source_type, locked.semester
    del locked  # об'єкт сесії не має жити до `run_mutation`: там блокувальне читання бачить актуальну ревізію

    if source_type == "SCHEDULE":
        parsed = parse_schedule_file(content, session_semester)
    else:
        parsed = parse_inp_file(content)
    if parsed.error is not None:
        code = parsed.error["code"]
        raise ApiError(FILE_ERROR_STATUS[code], code, parsed.error["message"])

    removed: list[ReplacementPlan] = []

    def action(row: SessionRow) -> Mutation:
        file_row = check(row)
        # Залежні зміни рахуються до будь-якої зміни файлу й за ефективним набором до заміни (data-model.md §9).
        loaded = load_input(db, row)
        plan = plan_replacement(next(f for f in loaded.sources if f.id == str(file_row.id)), loaded.changes)
        if file_row.source_type == "SCHEDULE":
            siblings = [f for f in list_files(db, row.id) if f.source_type == "SCHEDULE" and f.id != file_row.id]
            # Як у POST (`known`): дубль визначає вміст серед усіх розкладів сесії, включно з FAILED. Перевірка тут,
            # під блокуванням сесії, і до сумарних лімітів: чинний файл не змінюється (Епік 4 §14 п. 7).
            if any(f.content_hash == parsed.content_hash for f in siblings):
                message = "Цей файл уже додано."
                raise validation_failed([detail("/file", "INCONSISTENT_VALUE", message)], message)
            others = [f.payload for f in siblings if f.status in ACTIVE_STATUSES and f.payload]
            if parsed.payload is not None and exceeds_record_limits(others, parsed.payload):
                error = error_object("IMPORT_LIMIT_EXCEEDED", None, "SCHEDULE")
                raise ApiError(FILE_ERROR_STATUS["IMPORT_LIMIT_EXCEEDED"], error["code"], error["message"])
            file_row.filename = schedule_filename(file_row.slot_number, parsed.format)
        # Невдалий кандидат і дубль відхилено вище; підтвердження потрібне лише для успішної заміни (api.md §5).
        if plan.has_dependents and raw_accept_loss != "true":
            raise ApiError(
                409,
                "REPLACEMENT_CONFIRMATION_REQUIRED",
                "Заміна файлу видалить залежні від нього правки. Підтвердіть втрату правок.",
            )
        apply_replacement(plan, loaded.changes, loaded.effective, str(file_row.id))
        save_changes(loaded)
        removed.append(plan)
        file_row.format = parsed.format
        file_row.content_hash = parsed.content_hash
        file_row.status = parsed.status
        file_row.payload = parsed.payload
        file_row.warnings = parsed.warnings
        file_row.error = None
        file_row.generation += 1
        file_row.updated_at = now()
        db.flush()
        return Mutation(value=file_dto(file_row, row.semester), changed=True, affected_ids=[str(file_row.id)])

    mutation, response_meta = run_mutation(db, raw_session_id, raw_if_match, action)
    return (
        FileReplacedDTO(
            file=mutation.value,  # type: ignore[arg-type]
            removed_dependent_changes=RemovedDependentChangesDTO(
                edit_count=removed[0].edit_count,
                manual_entity_ids=removed[0].manual_entity_ids,
                mapping_discipline_ids=removed[0].mapping_discipline_ids,
                duplicate_decision_count=removed[0].duplicate_decision_count,
            ),
            mutation=MutationDTO(
                changed=True, affected_entity_ids=mutation.affected_ids, result_reset=mutation.result_reset
            ),
        ),
        response_meta,
    )


def replacement_impact(db: Session, raw_session_id: str | None, raw_file_id: str) -> tuple[ReplacementImpactDTO, Meta]:
    """Що втратиться за заміни файлу (api.md §5, data-model.md §9). Нічого не змінює; ревізія не потрібна."""

    def action(row: SessionRow) -> ReplacementImpactDTO:
        try:
            file_id = uuid.UUID(raw_file_id)
        except ValueError:
            raise not_found() from None
        file_row = get_file(db, row.id, file_id)
        if file_row is None:
            raise not_found()
        loaded = load_input(db, row)
        plan = plan_replacement(next(f for f in loaded.sources if f.id == str(file_row.id)), loaded.changes)
        return ReplacementImpactDTO(
            file_id=str(file_row.id),
            generation=file_row.generation,
            affected_edit_count=plan.edit_count,
            affected_manual_entity_ids=plan.manual_entity_ids,
            affected_mapping_discipline_ids=plan.mapping_discipline_ids,
            affected_duplicate_decision_count=plan.duplicate_decision_count,
        )

    return run_read(db, raw_session_id, action)
