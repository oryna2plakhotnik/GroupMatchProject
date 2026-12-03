"""Складання ефективного входу сесії та InputDTO (api.md §3, §6 GET /input; епік §5.3)."""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.db.models import SessionRow, SourceFileRow, WorkspaceRow
from app.domain.effective import EffectiveInput, Issue, SourceFile, SourceRef, build_effective_input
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
    MappingDTO,
    ProvenanceDTO,
    ProvenanceSourceDTO,
    ScheduleCourseDTO,
    UnresolvedRecordDTO,
    WarningDTO,
)
from app.schemas.session import AnalysisState, PeriodDTO, SessionStateDTO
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
    sources = [SourceFile(str(f.id), f.generation, f.source_type, f.status, f.payload, f.slot_number) for f in files]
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


def _provenance(
    sources: list[SourceRef], added_manually: bool, edited_fields: list[str] | None = None
) -> ProvenanceDTO:
    return ProvenanceDTO(
        sources=[
            ProvenanceSourceDTO(
                file_id=s.file_id, generation=s.generation, source_record_id=s.record_id, location=s.location
            )
            for s in sources
        ],
        added_manually=added_manually,
        manually_edited_fields=edited_fields or [],
    )


def input_dto(row: SessionRow, loaded: LoadedInput) -> InputDTO:
    e = loaded.effective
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
                provenance=_provenance(d.sources, d.added_manually, d.edited_fields),
            )
            for d in e.disciplines
        ],
        groups=[
            GroupDTO(
                id=g.id,
                discipline_id=g.discipline_id,
                name=g.name,
                display_name=g.display_name or g.name,
                status=g.status,  # type: ignore[arg-type]
                lesson_ids=g.lesson_ids,
                provenance=_provenance(g.sources, g.added_manually, g.edited_fields),
            )
            for g in e.groups
        ],
        # calendarPlacement визначає domain/ (api.md §3): ручні заняття мають повні координати, заняття розкладу —
        # PLACEABLE лише за відомих дня, часу й тижнів і підтвердженого періоду.
        lessons=[
            LessonDTO(
                id=x.id,
                discipline_id=x.discipline_id,
                type=x.type,  # type: ignore[arg-type]
                group_ids=x.group_ids,
                day=x.day,
                start_time=x.start_time,
                end_time=x.end_time,
                weeks=x.weeks,
                room=x.room,
                teacher=x.teacher,
                calendar_placement=CalendarPlacementDTO(
                    status=x.placement_status,  # type: ignore[arg-type]
                    reasons=x.placement_reasons,  # type: ignore[arg-type]
                ),
                provenance=_provenance(x.sources, x.added_manually, x.edited_fields),
            )
            for x in e.lessons
        ],
        # Підтверджені зіставлення лише з чинних розкладів (domain/effective.py); кандидат лише пропонує відповідник
        # і нічого не підтверджує (НП-8).
        mappings=[
            MappingDTO(discipline_id=m.discipline_id, course_record_ids=list(m.course_record_ids)) for m in e.mappings
        ],
        schedule_courses=[
            ScheduleCourseDTO(id=c.id, file_id=c.file_id, name=c.name, location=c.location) for c in e.schedule_courses
        ],
        mapping_candidates=[
            MappingCandidateDTO(
                discipline_id=c.discipline_id, course_record_ids=list(c.course_record_ids), match_kind=c.match_kind
            )
            for c in e.mapping_candidates
        ],
        unresolved_records=[
            UnresolvedRecordDTO(
                id=r.id,
                file_id=r.file_id,
                discipline_id=r.discipline_id,
                group_ids=r.group_ids,
                location=r.location,
                code=r.code,  # type: ignore[arg-type]
                message=r.message,
            )
            for r in e.unresolved_records
        ],
        issues=[issue_dto(i) for i in e.issues],
    )


def session_state_dto(row: SessionRow, loaded: LoadedInput, analysis_state: AnalysisState) -> SessionStateDTO:
    return SessionStateDTO(
        period=period_dto(row, loaded.effective.effective_week_count),
        plan_list_confirmed=loaded.changes.plan_list_confirmed,
        readiness=loaded.effective.readiness,  # type: ignore[arg-type]
        analysis_state=analysis_state,
    )
