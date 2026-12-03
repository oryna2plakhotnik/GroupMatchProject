"""WorkspaceChanges — JSONB `workspaces.changes` (data-model.md §7).

Валідація JSONB виконується тут, а не в БД (data-model.md §10). Розділи, які перший епік ще не змінює,
зберігаються як є.
"""

from typing import Any, Literal

from pydantic import Field, field_serializer, model_validator

from app.schemas.common import ApiModel, DisciplineType, LessonType, Semester, Time


class Mapping(ApiModel):
    """Підтверджене зіставлення дисципліни ІНП з курсами розкладу (data-model.md §7)."""

    discipline_id: str
    course_record_ids: list[str]


class ManualDiscipline(ApiModel):
    id: str
    name: str
    type: DisciplineType | None
    semester: Semester
    confirmed_present_in_inp: Literal[True]


class ManualGroup(ApiModel):
    id: str
    discipline_id: str
    name: str
    # Імена полів, виправлених через PATCH (api.md §3 `manuallyEditedFields`); для старих записів — порожній.
    edited_fields: list[str] = Field(default_factory=list)


class ManualLesson(ApiModel):
    id: str
    discipline_id: str
    type: LessonType
    group_ids: list[str]
    day: int
    start_time: Time
    end_time: Time
    weeks: list[int]
    room: str | None
    teacher: str | None
    edited_fields: list[str] = Field(default_factory=list)


class DisciplineTypeEdit(ApiModel):
    discipline_id: str
    type: DisciplineType


class DisciplineSemesterEdit(ApiModel):
    discipline_id: str
    semester: Semester


class GroupPatch(ApiModel):
    """Правка імпортованої групи (data-model.md §7): непорожній, лише передані поля."""

    name: str | None = None

    @model_validator(mode="after")
    def _not_empty(self) -> "GroupPatch":
        if not self.model_fields_set or all(v is None for v in self.model_dump().values()):
            raise ValueError("Patch не може бути порожнім.")
        return self


class LessonPatch(ApiModel):
    """Правка імпортованого заняття (data-model.md §7). `room` і `teacher` не редагуються: поле — помилка."""

    discipline_id: str | None = None
    type: LessonType | None = None
    group_ids: list[str] | None = None
    day: int | None = None
    start_time: Time | None = None
    end_time: Time | None = None
    weeks: list[int] | None = None

    @model_validator(mode="after")
    def _not_empty(self) -> "LessonPatch":
        if all(v is None for v in self.model_dump().values()):
            raise ValueError("Patch не може бути порожнім.")
        return self


class RecordEdit(ApiModel):
    """Правка імпортованого запису розкладу; початкові значення в `source_files.payload` не змінюються."""

    record_type: Literal["GROUP", "LESSON"]
    record_id: str
    patch: GroupPatch | LessonPatch

    @model_validator(mode="after")
    def _patch_matches_record_type(self) -> "RecordEdit":
        expected = GroupPatch if self.record_type == "GROUP" else LessonPatch
        if not isinstance(self.patch, expected):
            raise ValueError("Patch не відповідає типу запису.")
        return self

    @field_serializer("patch")
    def _dump_patch(self, patch: GroupPatch | LessonPatch) -> dict[str, Any]:
        # Лише передані поля: `null` у patch не допускається, тож `exclude_none` не губить значень.
        return patch.model_dump(by_alias=True, exclude_none=True)


class SuppressedRecord(ApiModel):
    """Видалення помилково розпізнаного запису: виправлення розпізнавання, а не виключення групи."""

    record_type: Literal["GROUP", "LESSON"]
    record_id: str
    reason: Literal["PARSING_ERROR"]


class DuplicateDecision(ApiModel):
    """Рішення студента щодо можливого дубля: однакові записи чи різні (data-model.md §7; api.md §6).

    `MERGE_SAME` обʼєднує групи в одну, не гублячи походження чи різних занять; `KEEP_DISTINCT` залишає їх окремими.
    """

    record_type: Literal["GROUP", "LESSON"]
    record_ids: list[str]
    decision: Literal["MERGE_SAME", "KEEP_DISTINCT"]

    @model_validator(mode="after")
    def _at_least_two_distinct(self) -> "DuplicateDecision":
        if len(set(self.record_ids)) < 2:
            raise ValueError("Потрібно щонайменше два різні записи.")
        return self


class WorkspaceChanges(ApiModel):
    schema_version: Literal[1] = 1
    plan_list_confirmed: bool = False

    manual_disciplines: list[ManualDiscipline] = Field(default_factory=list)
    manual_groups: list[ManualGroup] = Field(default_factory=list)
    manual_lessons: list[ManualLesson] = Field(default_factory=list)

    mappings: list[Mapping] = Field(default_factory=list)
    discipline_type_edits: list[DisciplineTypeEdit] = Field(default_factory=list)
    discipline_semester_edits: list[DisciplineSemesterEdit] = Field(default_factory=list)
    record_edits: list[RecordEdit] = Field(default_factory=list)
    suppressed_records: list[SuppressedRecord] = Field(default_factory=list)

    no_scheduled_classes_discipline_ids: list[str] = Field(default_factory=list)
    confirmed_group_ids: list[str] = Field(default_factory=list)
    period_confirmations: list[dict[str, Any]] = Field(default_factory=list)

    duplicate_decisions: list[DuplicateDecision] = Field(default_factory=list)

    @model_validator(mode="after")
    def _one_record_one_correction(self) -> "WorkspaceChanges":
        """Один `RecordEdit` і один `SuppressedRecord` на запис (епік 8 §6.1; data-model.md §10)."""
        for name, items in (("recordEdits", self.record_edits), ("suppressedRecords", self.suppressed_records)):
            keys = [(x.record_type, x.record_id) for x in items]
            if len(set(keys)) != len(keys):
                raise ValueError(f"{name}: запис не може повторюватися.")
        return self
