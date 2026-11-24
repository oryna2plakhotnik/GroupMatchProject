"""Складання ефективного входу сесії та InputDTO (api.md §3, §6 GET /input; епік §5.3)."""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.db.models import SessionRow, SourceFileRow, WorkspaceRow
from app.domain.effective import EffectiveInput, Issue, SourceFile, build_effective_input
from app.domain.matching import mapping_candidates
from app.domain.schedule_courses import read_schedule_courses
from app.repositories.files import list_files
from app.repositories.sessions import get_workspace
from app.schemas.errors import ErrorObject
from app.schemas.input import (
    CalendarPlacementDTO,
    DisciplineDTO,
    FileDTO,
    GroupDTO,
    InputDTO,
    InputIssue,
    LessonDTO,
    MappingCandidateDTO,
    ProvenanceDTO,
    ProvenanceSourceDTO,
    ScheduleCourseDTO,
    WarningDTO,
)
from app.schemas.session import PeriodDTO, SessionStateDTO
from app.schemas.workspace import WorkspaceChanges


@dataclass
class LoadedInput:
    files: list[SourceFileRow]
    workspace: WorkspaceRow
    changes: WorkspaceChanges
    effective: EffectiveInput
    sources: list[SourceFile]


def load_input(db: Session, row: SessionRow) -> LoadedInput:
    files = list_files(db, row.id)
    workspace = get_workspace(db, row.id)
    changes = WorkspaceChanges.model_validate(workspace.changes)
    sources = [SourceFile(str(f.id), f.generation, f.source_type, f.status, f.payload) for f in files]
    effective = build_effective_input(row.semester, row.week_count, sources, changes)
    return LoadedInput(files=files, workspace=workspace, changes=changes, effective=effective, sources=sources)


def save_changes(loaded: LoadedInput) -> None:
    loaded.workspace.changes = loaded.changes.model_dump(by_alias=True)


def period_dto(row: SessionRow, effective_week_count: int) -> PeriodDTO:
    return PeriodDTO(semester=row.semester, week_count=row.week_count, effective_week_count=effective_week_count)


def _period_confirmed(f: SourceFileRow, session_semester: str) -> bool:
    """ІНП охоплює навчальний рік і підтвердження періоду не потребує (api.md §5). Розклад підтверджений, якщо
    семестр у його шапці відомий і збігається із семестром сесії (розбіжність відхиляється як FILE_PERIOD_MISMATCH)."""
    if f.source_type == "INP":
        return True
    if f.status == "FAILED" or f.payload is None:
        return False
    return bool(f.payload["periodEvidence"]["semester"] == session_semester)


def file_dto(f: SourceFileRow, session_semester: str) -> FileDTO:
    return FileDTO(
        id=str(f.id),
        filename=f.filename,
        source_type=f.source_type,  # type: ignore[arg-type]
        format=f.format,  # type: ignore[arg-type]
        generation=f.generation,
        status=f.status,  # type: ignore[arg-type]
        period_confirmed=_period_confirmed(f, session_semester),
        warnings=[WarningDTO.model_validate(w) for w in f.warnings],
        error=ErrorObject.model_validate(f.error) if f.error else None,
    )


def issue_dto(issue: Issue) -> InputIssue:
    return InputIssue(
        code=issue.code,
        discipline_id=issue.discipline_id,
        group_id=issue.group_id,  # type: ignore[arg-type]
        record_id=issue.record_id,
        message=issue.message,
    )


def _manual_provenance() -> ProvenanceDTO:
    return ProvenanceDTO(sources=[], added_manually=True, manually_edited_fields=[])


def _confirmed_mappings(changes: WorkspaceChanges) -> dict[str, list[str]]:
    """Підтверджені зіставлення `{disciplineId: [courseRecordId]}` (типізований `Mapping` — у частині PUT mapping)."""
    return {m["disciplineId"]: list(m["courseRecordIds"]) for m in changes.mappings}


def input_dto(row: SessionRow, loaded: LoadedInput) -> InputDTO:
    e = loaded.effective
    courses = read_schedule_courses(loaded.sources)
    placeable = CalendarPlacementDTO(status="PLACEABLE", reasons=[])
    return InputDTO(
        period=period_dto(row, e.effective_week_count),
        plan_list_confirmed=loaded.changes.plan_list_confirmed,
        readiness=e.readiness,  # type: ignore[arg-type]
        files=[file_dto(f, row.semester) for f in loaded.files],
        disciplines=[
            DisciplineDTO(
                id=d.id,
                name=d.name,
                type=d.type,  # type: ignore[arg-type]
                semester=d.semester,  # type: ignore[arg-type]
                status=d.status,  # type: ignore[arg-type]
                data_complete=d.data_complete,
                provenance=ProvenanceDTO(
                    sources=[
                        ProvenanceSourceDTO(
                            file_id=s.file_id,
                            generation=s.generation,
                            source_record_id=s.record_id,
                            location=s.location,
                        )
                        for s in d.sources
                    ],
                    added_manually=d.added_manually,
                    manually_edited_fields=d.edited_fields,
                ),
            )
            for d in e.disciplines
        ],
        groups=[
            GroupDTO(
                id=g.id,
                discipline_id=g.discipline_id,
                name=g.name,
                status=g.status,  # type: ignore[arg-type]
                lesson_ids=g.lesson_ids,
                provenance=_manual_provenance(),
            )
            for g in e.groups
        ],
        # Ручні заняття мають повні координати, тому розміщуються в календарі (епік §5.3).
        lessons=[
            LessonDTO(
                id=x.id,
                discipline_id=x.discipline_id,
                type=x.type,
                group_ids=x.group_ids,  # type: ignore[arg-type]
                day=x.day,
                start_time=x.start_time,
                end_time=x.end_time,
                weeks=x.weeks,
                room=x.room,
                teacher=x.teacher,
                calendar_placement=placeable,
                provenance=_manual_provenance(),
            )
            for x in e.lessons
        ],
        # Зіставлень, групи й заняття розкладів (4.2) і `PUT …/mapping` додають інші частини Епіку 4; кандидат лише
        # пропонує відповідник і нічого не підтверджує (НП-8).
        mappings=[],
        schedule_courses=[
            ScheduleCourseDTO(id=c.id, file_id=c.file_id, name=c.name, location=c.location) for c in courses
        ],
        mapping_candidates=[
            MappingCandidateDTO(
                discipline_id=c.discipline_id, course_record_ids=list(c.course_record_ids), match_kind=c.match_kind
            )
            for c in mapping_candidates(e.disciplines, courses, _confirmed_mappings(loaded.changes))
        ],
        unresolved_records=[],
        issues=[issue_dto(i) for i in e.issues],
    )


def session_state_dto(row: SessionRow, loaded: LoadedInput) -> SessionStateDTO:
    return SessionStateDTO(
        period=period_dto(row, loaded.effective.effective_week_count),
        plan_list_confirmed=loaded.changes.plan_list_confirmed,
        readiness=loaded.effective.readiness,  # type: ignore[arg-type]
        # analysis_results у першому епіку не створюється, тож запуску ще не було (api.md §2).
        analysis_state="NOT_STARTED",
    )
