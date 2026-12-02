import type { components } from "@groupmatch/shared/src/api";

type Schemas = components["schemas"];
export type HealthDTO = Schemas["HealthDTO"];
export type PeriodDTO = Schemas["PeriodDTO"];
export type SessionStateDTO = Schemas["SessionStateDTO"];
export type InputDTO = Schemas["InputDTO"];
export type FileDTO = Schemas["FileDTO"];
export type FileUploadItem = Schemas["FileCreatedItem"] | Schemas["FileAlreadyPresentItem"];
export type DisciplineDTO = Schemas["DisciplineDTO"];
export type GroupDTO = Schemas["GroupDTO"];
export type LessonDTO = Schemas["LessonDTO"];
export type LessonCreateIn = Schemas["LessonCreateIn"];
export type LessonPatchIn = Schemas["LessonPatchIn"];
export type ProvenanceDTO = Schemas["ProvenanceDTO"];
export type ScheduleCourseDTO = Schemas["ScheduleCourseDTO"];
export type MappingCandidateDTO = Schemas["MappingCandidateDTO"];
export type UnresolvedRecordDTO = Schemas["UnresolvedRecordDTO"];
export type DuplicateDecisionIn = Schemas["DuplicateDecision"];
export type ErrorObject = Schemas["ErrorObject"];
export type Meta = Schemas["Meta"];
export type Semester = PeriodDTO["semester"];
export type AnalysisDTO = Schemas["AnalysisDTO"];
export type AnalysisDetails = Schemas["AnalysisDetails"];
export type DisciplineAnalysis = Schemas["DisciplineAnalysis"];
export type GroupAnalysis = Schemas["GroupAnalysis"];
export type SingleReplacementContext = Schemas["SingleReplacementContext"];
export type ChangePackage = Schemas["ChangePackage"];
export type GroupChange = Schemas["GroupChange"];
export type SelectionCondition = Schemas["SelectionCondition"];
export type ConflictDTO = Schemas["ConflictDTO"];
export type CalendarOverlapDTO = Schemas["CalendarOverlapDTO"];
export type CalendarPlacementDTO = Schemas["CalendarPlacementDTO"];
export type RegistrationHint = Schemas["RegistrationHint"];
export type ResultWarning = Schemas["ResultWarning"];
export type InputConfirmedDTO = Schemas["InputConfirmedDTO"];
export type InputIssue = Schemas["InputIssue"];
export type ReplacementImpactDTO = Schemas["ReplacementImpactDTO"];
export type DisciplinePatchIn = Schemas["DisciplinePatchIn"];
export type AnalysisScope = Schemas["AnalysisStartIn"]["scope"];
export type AttendanceValue = Schemas["AttendanceIn"]["value"];

const API_URL = import.meta.env.VITE_API_URL ?? "";
const SESSION_KEY = "groupmatch.sessionId";
// Назва файлу розкладу може містити ПІБ: на сервер іде нейтральне ім'я, формат сервер визначає за вмістом
// (Епік 4 §6.5, §14 п. 10). `uploadInp` за §6.5 не змінюється (рев'ю PR #152, п. 1).
const NEUTRAL_FILENAME = "upload";

/** Помилка API: серверний ErrorObject (api.md §10) або клієнтська мережева помилка (api.md §13). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly details: ErrorObject["details"] = [],
  ) {
    super(message);
  }
}

// Секрет сесії зберігається лише в localStorage (ADR-0005); дані сесії — на сервері.
export const sessionStore = {
  get: (): string | null => localStorage.getItem(SESSION_KEY),
  set: (id: string) => localStorage.setItem(SESSION_KEY, id),
  clear: () => localStorage.removeItem(SESSION_KEY),
};

/** Коди, після яких цю сесію відновити неможливо (api.md §2 «Доступ»). */
export const LOST_SESSION_CODES = ["SESSION_EXPIRED", "SESSION_NOT_FOUND", "INVALID_SESSION_ID", "SESSION_REQUIRED"];

interface RequestOptions {
  method?: string;
  body?: unknown;
  form?: FormData;
  revision?: number;
}

async function request<T>(path: string, { method = "GET", body, form, revision }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const sessionId = sessionStore.get();
  if (sessionId) headers["X-Session-ID"] = sessionId;
  if (revision !== undefined) headers["If-Match"] = `"input-${revision}"`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Сервер недоступний. Перевірте з’єднання й спробуйте ще раз.", undefined, "NETWORK_ERROR");
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const err = payload?.error as ErrorObject | undefined;
    throw new ApiError(err?.message ?? `Помилка сервера (HTTP ${res.status}).`, res.status, err?.code, err?.details ?? []);
  }
  return payload as T;
}

export interface Envelope<T> {
  data: T;
  meta: Meta;
}

export async function fetchHealth(): Promise<HealthDTO> {
  return request<HealthDTO>("/health");
}

export const api = {
  createSession: (semester: Semester, weekCount?: number) =>
    request<Envelope<Schemas["SessionCreatedDTO"]>>("/sessions", {
      method: "POST",
      body: weekCount === undefined ? { semester } : { semester, weekCount },
    }),
  getSession: () => request<Envelope<SessionStateDTO>>("/session"),
  getInput: () => request<Envelope<InputDTO>>("/input"),
  /** Зміна лише кількості навчальних тижнів (api.md §2); семестр сесії не змінюється. */
  patchSession: (weekCount: number, revision: number) =>
    request<Envelope<Schemas["SessionPatchedDTO"]>>("/session", { method: "PATCH", body: { weekCount }, revision }),
  /** Поточний результат аналізу (api.md §7); `data = null`, якщо аналіз ще не запускали. */
  getAnalysis: () => request<Envelope<AnalysisDTO | null>>("/analysis"),
  /** Запуск аналізу (api.md §7): синхронно в межах запиту; редакція даних — в `If-Match`. */
  runAnalysis: (scope: AnalysisScope, revision: number) =>
    request<Envelope<AnalysisDTO>>("/analysis", { method: "POST", body: { scope }, revision }),
  uploadInp: (file: File, revision: number) => {
    const clientFileId = crypto.randomUUID();
    const form = new FormData();
    form.append("manifest", JSON.stringify([{ clientFileId, sourceType: "INP" }]));
    form.append(`file_${clientFileId}`, file);
    return request<Envelope<Schemas["FilesUploadedDTO"]>>("/files", { method: "POST", form, revision });
  },
  /** Кілька розкладів одним запитом (api.md §5). `clientFileIds` — у порядку `files`, щоб зіставити результати. */
  uploadSchedules: async (files: File[], revision: number) => {
    const clientFileIds = files.map(() => crypto.randomUUID());
    const form = new FormData();
    form.append(
      "manifest",
      JSON.stringify(clientFileIds.map((clientFileId) => ({ clientFileId, sourceType: "SCHEDULE" }))),
    );
    files.forEach((file, i) => form.append(`file_${clientFileIds[i]}`, file, NEUTRAL_FILENAME));
    const response = await request<Envelope<Schemas["FilesUploadedDTO"]>>("/files", { method: "POST", form, revision });
    return { response, clientFileIds };
  },
  /**
   * Заміна файлу (api.md §5). Без `acceptLoss` сервер відповідає 409 `REPLACEMENT_CONFIRMATION_REQUIRED`, якщо заміна
   * видалить залежні правки; `true` надсилається лише після явного підтвердження студента (без автоповтору).
   */
  replaceFile: (fileId: string, file: File, generation: number, revision: number, acceptLoss = false) => {
    const form = new FormData();
    form.append("file", file, NEUTRAL_FILENAME);
    form.append("expectedGeneration", String(generation));
    form.append("acceptDependentChangesLoss", acceptLoss ? "true" : "false");
    return request<Envelope<Schemas["FileReplacedDTO"]>>(`/files/${fileId}`, { method: "PUT", form, revision });
  },
  /** Що втратиться після заміни файлу (api.md §6); нічого не змінює, `If-Match` не потрібен. */
  getReplacementImpact: (fileId: string) =>
    request<Envelope<ReplacementImpactDTO>>(`/files/${fileId}/replacement-impact`),
  /** Підтвердження зіставлення дисципліни з курсами розкладу (api.md §6): кандидат лише пропонує, студент підтверджує. */
  confirmMapping: (disciplineId: string, courseRecordIds: string[], revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/disciplines/${disciplineId}/mapping`, {
      method: "PUT",
      body: { courseRecordIds },
      revision,
    }),
  /** Підтвердження складу занять групи (api.md §6): `confirmed: false` знімає підтвердження. */
  confirmGroup: (groupId: string, confirmed: boolean, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/groups/${groupId}/confirmation`, {
      method: "PUT",
      body: { confirmed },
      revision,
    }),
  /** Рішення щодо можливого дубля (api.md §6): записи не зникають, знімається лише позначка дубля. */
  resolveDuplicate: (decision: DuplicateDecisionIn, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>("/input/duplicate-resolution", {
      method: "PUT",
      body: decision,
      revision,
    }),
  /** «Немає планових занять» (`NO_SCHEDULED_CLASSES`) або повернення `REGULAR` (api.md §6). */
  setAttendance: (disciplineId: string, value: AttendanceValue, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/disciplines/${disciplineId}/attendance`, {
      method: "PUT",
      body: { value },
      revision,
    }),
  /** Виправлення типу й семестру дисципліни; патч непорожній, без `null` (api.md §6). */
  patchDiscipline: (disciplineId: string, patch: DisciplinePatchIn, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/disciplines/${disciplineId}`, {
      method: "PATCH",
      body: patch,
      revision,
    }),
  /** Відновлення пропущеного пункту ІНП (api.md §6): семестр бере сервер; підтвердження — завжди `true`. */
  addDiscipline: (name: string, type: DisciplineDTO["type"], revision: number) =>
    request<Envelope<Schemas["DisciplineCreatedDTO"]>>("/disciplines", {
      method: "POST",
      body: { name, type, confirmedPresentInInp: true },
      revision,
    }),
  /** Перейменування групи (8.3). Інших полів групи `PATCH` не змінює. */
  patchGroup: (groupId: string, name: string, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/groups/${groupId}`, { method: "PATCH", body: { name }, revision }),
  /** Видалення помилково розпізнаної групи; лише `reason=PARSING_ERROR` з підтвердженням (api.md, епік 8 §6.4). */
  deleteGroup: (groupId: string, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/groups/${groupId}?reason=PARSING_ERROR&confirm=true`, {
      method: "DELETE",
      revision,
    }),
  /** Виправлення заняття (8.3): надсилаються лише змінені поля. */
  patchLesson: (lessonId: string, patch: LessonPatchIn, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/lessons/${lessonId}`, { method: "PATCH", body: patch, revision }),
  deleteLesson: (lessonId: string, revision: number) =>
    request<Envelope<Schemas["MutationDTO"]>>(`/lessons/${lessonId}?reason=PARSING_ERROR&confirm=true`, {
      method: "DELETE",
      revision,
    }),
  /** Підтвердження переліку дисциплін; `periodConfirmations` у Епіку 2 лише `[]` (епік 2 §6.3). */
  confirmPlanList: (revision: number) =>
    request<Envelope<InputConfirmedDTO>>("/input/confirm", {
      method: "POST",
      body: { confirmPlanList: true, periodConfirmations: [] },
      revision,
    }),
  addGroup: (disciplineId: string, name: string, revision: number) =>
    request<Envelope<Schemas["GroupCreatedDTO"]>>(`/disciplines/${disciplineId}/groups`, {
      method: "POST",
      body: { name },
      revision,
    }),
  addLesson: (disciplineId: string, lesson: LessonCreateIn, revision: number) =>
    request<Envelope<Schemas["LessonCreatedDTO"]>>(`/disciplines/${disciplineId}/lessons`, {
      method: "POST",
      body: lesson,
      revision,
    }),
};
