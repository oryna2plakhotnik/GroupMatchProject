"""DTO операцій із файлами (api.md §5)."""

from typing import Literal

from app.schemas.common import ApiModel, MutationDTO
from app.schemas.input import FileDTO


class ManifestItem(ApiModel):
    client_file_id: str
    source_type: Literal["INP", "SCHEDULE"]


class DuplicateWarningDTO(ApiModel):
    code: Literal["DUPLICATE_FILE"]
    message: str


class FileCreatedItem(ApiModel):
    client_file_id: str
    outcome: Literal["CREATED"]
    file: FileDTO


class FileAlreadyPresentItem(ApiModel):
    client_file_id: str
    outcome: Literal["ALREADY_PRESENT"]
    existing_file_id: str
    warning: DuplicateWarningDTO


class FilesUploadedDTO(ApiModel):
    items: list[FileCreatedItem | FileAlreadyPresentItem]
    input_changed: bool


class RemovedDependentChangesDTO(ApiModel):
    edit_count: int
    manual_entity_ids: list[str]
    mapping_discipline_ids: list[str]
    duplicate_decision_count: int


class FileReplacedDTO(ApiModel):
    file: FileDTO
    removed_dependent_changes: RemovedDependentChangesDTO
    mutation: MutationDTO


class ReplacementImpactDTO(ApiModel):
    """Наслідки заміни файлу (api.md §5 `GET /files/{id}/replacement-impact`); нічого не змінює."""

    file_id: str
    generation: int
    affected_edit_count: int
    affected_manual_entity_ids: list[str]
    affected_mapping_discipline_ids: list[str]
    affected_duplicate_decision_count: int
