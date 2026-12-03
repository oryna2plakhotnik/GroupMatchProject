// МОК для розробки — не результат аналізу. Конструктори дрібних об'єктів для фікстур (Епік 5, §6.8).
// Назви умовні, без персональних даних. Не імпортується поза dev-маршрутом і тестами.
import type {
  AnalysisDTO,
  AnalysisDetails,
  CalendarOverlapDTO,
  DisciplineDTO,
  GroupDTO,
  InputDTO,
  LessonDTO,
  PeriodDTO,
} from "../../../api";

export const PERIOD = { semester: "AUTUMN", weekCount: 14, effectiveWeekCount: 14 } satisfies PeriodDTO;
export const INPUT_REVISION = 7;
export const CALCULATED_AT = "2026-11-25T10:00:00.000Z";

const provenance = (id: string) => ({
  sources: [{ fileId: "mock-file", generation: 1, sourceRecordId: id, location: "мок" }],
  addedManually: false,
  manuallyEditedFields: [],
});

export function discipline(id: string, name: string, status: DisciplineDTO["status"] = "CONFIRMED"): DisciplineDTO {
  return {
    id,
    name,
    type: "MANDATORY",
    semester: "AUTUMN",
    status,
    dataComplete: status === "CONFIRMED" || status === "NO_SCHEDULED_CLASSES",
    provenance: provenance(id),
  };
}

export function group(
  id: string,
  disciplineId: string,
  name: string,
  lessonIds: string[],
  status: GroupDTO["status"] = "COMPLETE",
): GroupDTO {
  // `displayName` у фікстурах не задається: підпис береться з `name` (`groupLabel`), тож тести можуть міняти `name`.
  return { id, disciplineId, name, status, lessonIds, provenance: provenance(id) } as unknown as GroupDTO;
}

interface LessonSpec {
  id: string;
  disciplineId: string;
  groupIds: string[];
  type?: "LECTURE" | "PRACTICE";
  day?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  weeks?: number[] | null;
  unplacedReasons?: LessonDTO["calendarPlacement"]["reasons"];
}

const ALL_WEEKS = Array.from({ length: 14 }, (_, i) => i + 1);

export function lesson(spec: LessonSpec): LessonDTO {
  const reasons = spec.unplacedReasons ?? [];
  return {
    id: spec.id,
    disciplineId: spec.disciplineId,
    type: spec.type ?? "PRACTICE",
    groupIds: spec.groupIds,
    day: spec.day === undefined ? 1 : spec.day,
    startTime: spec.startTime === undefined ? "10:00" : spec.startTime,
    endTime: spec.endTime === undefined ? "11:20" : spec.endTime,
    weeks: spec.weeks === undefined ? ALL_WEEKS : spec.weeks,
    room: null,
    teacher: null,
    calendarPlacement: { status: reasons.length ? "UNPLACED" : "PLACEABLE", reasons },
    provenance: provenance(spec.id),
  };
}

export function overlap(
  lessonIds: [string, string],
  kind: CalendarOverlapDTO["kind"],
  rest: Partial<CalendarOverlapDTO> = {},
): CalendarOverlapDTO {
  return {
    lessonIds,
    kind,
    jointGroupIds: [],
    day: 1,
    overlapStartTime: "10:00",
    overlapEndTime: "11:20",
    weeks: ALL_WEEKS,
    isInevitable: null,
    proofScope: null,
    explanation: "Умовне пояснення мок-даних.",
    ...rest,
  };
}

const NO_DETAILS = {
  coverage: null,
  outcome: "UNDETERMINED",
  classificationComplete: false,
  calculatedAt: null,
  error: null,
  details: null,
} satisfies Partial<AnalysisDTO>;

/** Основа для станів без `details` (NOT_CALCULATED, RUNNING, TIMED_OUT, FAILED). */
export function withoutDetails(id: string, rest: Partial<AnalysisDTO> & Pick<AnalysisDTO, "executionStatus">): AnalysisDTO {
  return { id, inputRevision: INPUT_REVISION, ...NO_DETAILS, ...rest };
}

/** Завершений результат: `COMPLETED`, `classificationComplete = true`, `overlapOverviewComplete = true` (api.md §8). */
export function completed(
  id: string,
  rest: Pick<AnalysisDTO, "coverage" | "outcome">,
  details: Omit<AnalysisDetails, "schemaVersion" | "period" | "overlapOverviewComplete" | "forcedConflicts"> &
    Partial<Pick<AnalysisDetails, "forcedConflicts">>,
): AnalysisDTO {
  return {
    id,
    inputRevision: INPUT_REVISION,
    executionStatus: "COMPLETED",
    ...rest,
    classificationComplete: true,
    calculatedAt: CALCULATED_AT,
    error: null,
    details: { schemaVersion: 2, period: PERIOD, overlapOverviewComplete: true, forcedConflicts: [], ...details },
  };
}

/** `InputDTO`, який відповідає каталогу результату: те, що показує календар без позначок аналізу (overview.md §5.1). */
export function inputFor(catalog: AnalysisDetails["catalog"], readiness: InputDTO["readiness"] = "FULL"): InputDTO {
  return {
    period: PERIOD,
    planListConfirmed: true,
    readiness,
    files: [],
    disciplines: catalog.disciplines,
    groups: catalog.groups,
    lessons: catalog.lessons,
    mappings: [],
    scheduleCourses: [],
    mappingCandidates: [],
    unresolvedRecords: catalog.unresolvedRecords,
    issues: catalog.issues,
  };
}
