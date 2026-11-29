"""WorkspaceChanges — JSONB `workspaces.changes` (data-model.md §7).

Валідація JSONB виконується тут, а не в БД (data-model.md §10). Розділи, які перший епік ще не змінює,
зберігаються як є.
"""

from typing import Any, Literal

from pydantic import Field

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


class WorkspaceChanges(ApiModel):
    schema_version: Literal[1] = 1
    plan_list_confirmed: bool = False

    manual_disciplines: list[ManualDiscipline] = Field(default_factory=list)
    manual_groups: list[ManualGroup] = Field(default_factory=list)
    manual_lessons: list[ManualLesson] = Field(default_factory=list)

    mappings: list[Mapping] = Field(default_factory=list)
    discipline_type_edits: list[DisciplineTypeEdit] = Field(default_factory=list)
    discipline_semester_edits: list[DisciplineSemesterEdit] = Field(default_factory=list)
    record_edits: list[dict[str, Any]] = Field(default_factory=list)
    suppressed_records: list[dict[str, Any]] = Field(default_factory=list)

    no_scheduled_classes_discipline_ids: list[str] = Field(default_factory=list)
    confirmed_group_ids: list[str] = Field(default_factory=list)
    period_confirmations: list[dict[str, Any]] = Field(default_factory=list)

    duplicate_decisions: list[dict[str, Any]] = Field(default_factory=list)
