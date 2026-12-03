import { LOST_SESSION_CODES } from "../api";
import type { AnalysisDTO, CalendarOverlapDTO, DisciplineAnalysis, DisciplineDTO, GroupChange, GroupDTO, InputDTO, LessonDTO, SelectionCondition } from "../api";
import type { Tone } from "../ui/Chip";
import { groupLabel } from "./groupLabel";

// Чисті функції подання результату аналізу (`docs/epics/05-results-calendar.md` §6.1, §6.3, §6.4, §6.9).
// Бізнес-правил тут немає: категорії, перетини й висновки обчислює backend; ми лише обираємо, що показати.

export type ResultValidity = "NONE" | "STALE" | "NOT_CALCULATED" | "RUNNING" | "VALID";

/** Чинність результату щодо поточної `inputRevision` (§6.3). */
export function resultValidity(analysis: AnalysisDTO | null, inputRevision: number): ResultValidity {
  if (!analysis) return "NONE";
  if (analysis.inputRevision !== inputRevision) return "STALE";
  if (analysis.executionStatus === "NOT_CALCULATED") return "NOT_CALCULATED";
  if (analysis.executionStatus === "RUNNING") return "RUNNING";
  return "VALID";
}

export type OverallStatusKind =
  | "COMPATIBLE"
  | "NO_SOLUTION"
  | "PARTIAL"
  | "TIMED_OUT"
  | "TIMED_OUT_SET_FOUND"
  | "FAILED"
  | "RUNNING"
  | "NOT_CALCULATED"
  | "UNDETERMINED";

export interface OverallStatus {
  kind: OverallStatusKind;
  title: string;
  tone: Tone;
  description: string;
}

/**
 * Заголовок, тон і пояснення стану сторінки результату (§6.4, §6.10).
 * Викликати лише для чинного результату (`resultValidity === "VALID"`); чинність функція не перевіряє.
 */
export function overallStatus(a: AnalysisDTO): OverallStatus {
  switch (a.executionStatus) {
    case "NOT_CALCULATED":
      return {
        kind: "NOT_CALCULATED",
        title: "Аналіз ще не виконано",
        tone: "neu",
        description: "Дані змінено або аналіз ще не виконано для поточних даних.",
      };
    case "RUNNING":
      return { kind: "RUNNING", title: "Аналіз уже виконується", tone: "neu", description: "Стан можна перевірити кнопкою «Перевірити стан»." };
    case "FAILED":
      return {
        kind: "FAILED",
        title: "Не вдалося виконати аналіз",
        tone: "err",
        description: a.error?.message ?? "Дані студента збережено.",
      };
    case "TIMED_OUT":
      if (a.outcome === "COMPATIBLE_SELECTION_FOUND") {
        return {
          kind: "TIMED_OUT_SET_FOUND",
          title: "Не вдалося завершити аналіз",
          tone: "warn",
          description:
            "Сумісний набір існує, категоризацію не завершено. Категорії не подаються як остаточні. Таймаут не доводить відсутності рішення." +
            (a.coverage === "PARTIAL" ? " Висновок стосується лише перевіреної частини." : ""),
        };
      }
      return {
        kind: "TIMED_OUT",
        title: "Не вдалося завершити аналіз",
        tone: "warn",
        description:
          "Час обчислення вичерпано. Таймаут не доводить відсутності рішення." +
          (a.coverage === "PARTIAL" ? " Дані часткові: висновки стосуватимуться лише перевіреної частини." : ""),
      };
    case "COMPLETED":
      if (a.coverage === "PARTIAL") {
        return {
          kind: "PARTIAL",
          title: "Частковий аналіз",
          tone: "warn",
          description:
            a.outcome === "NO_COMPATIBLE_SOLUTION"
              ? "У перевіреній частині спільного сумісного варіанта немає. Це не доводить відсутності рішення для всього ІНП."
              : "Висновки стосуються лише перевіреної частини ІНП.",
        };
      }
      if (a.outcome === "NO_COMPATIBLE_SOLUTION") {
        return {
          kind: "NO_SOLUTION",
          title: "Сумісного рішення немає",
          tone: "warn",
          description: "За поточних даних немає повної комбінації без накладок",
        };
      }
      if (a.outcome !== "COMPATIBLE_SELECTION_FOUND") {
        // Непідтверджений висновок не видаємо за доведений (AGENTS §6): COMPLETED без доведеного набору чи його відсутності.
        return {
          kind: "UNDETERMINED",
          title: "Результат не визначено",
          tone: "neu",
          description: "Сервер не повернув доведеного висновку про сумісність.",
        };
      }
      return {
        kind: "COMPATIBLE",
        title: "Сумісний вибір знайдено",
        tone: "ok",
        description:
          "Це висновок про існування сумісного набору, а не вибір за студента. Видимі перетини інших варіантів йому не суперечать.",
      };
  }
}

/**
 * Режим категоризації всього результату. `classificationMode` задається на дисципліну (`api.md` §8), тож береться не з
 * першої: достатньо однієї `LOCAL` (П-1) дисципліни, щоб результат вважався локальним; `NONE` (дисципліна без вибору
 * групи) глобальному режиму не заважає. Лише подання, нової логіки аналізу немає.
 */
export function resultClassificationMode(
  disciplines: readonly Pick<DisciplineAnalysis, "classificationMode">[],
): "GLOBAL" | "LOCAL" | "NONE" {
  if (disciplines.some((d) => d.classificationMode === "LOCAL")) return "LOCAL";
  if (disciplines.some((d) => d.classificationMode === "GLOBAL")) return "GLOBAL";
  return "NONE";
}

export interface CalendarSource {
  kind: "ANALYSIS" | "INPUT";
  lessons: LessonDTO[];
  /** `null` — позначок перетинів немає (джерело — `InputDTO`). */
  overlaps: CalendarOverlapDTO[] | null;
  /** `null` для джерела `INPUT`: позначок перетинів немає, тож застереження про неповний огляд не потрібне. */
  overlapOverviewComplete: boolean | null;
}

/** Єдина форма джерела календаря: каталог результату лише для чинного COMPLETED, інакше `InputDTO` (§6.3). */
export function toCalendarSource(input: InputDTO, analysis: AnalysisDTO | null, inputRevision: number): CalendarSource {
  const details = analysis?.details;
  if (analysis && details && analysis.executionStatus === "COMPLETED" && resultValidity(analysis, inputRevision) === "VALID") {
    return {
      kind: "ANALYSIS",
      lessons: details.catalog.lessons,
      overlaps: details.calendarOverlaps,
      overlapOverviewComplete: details.overlapOverviewComplete,
    };
  }
  return { kind: "INPUT", lessons: input.lessons, overlaps: null, overlapOverviewComplete: null };
}

export type ExportUnavailableReason =
  | "NO_RESULT"
  | "OUTDATED"
  | "NOT_COMPLETED"
  | "CLASSIFICATION_INCOMPLETE"
  | "OVERLAP_OVERVIEW_INCOMPLETE"
  | "UNSUPPORTED_SCHEMA";

export type ExportAvailability = { available: true } | { available: false; reason: ExportUnavailableReason };

/** Умови експорту (`api.md` §14): чинна редакція, COMPLETED, повна категоризація й огляд перетинів, schemaVersion = 2. */
export function exportAvailability(analysis: AnalysisDTO | null, inputRevision: number): ExportAvailability {
  if (!analysis) return { available: false, reason: "NO_RESULT" };
  if (analysis.inputRevision !== inputRevision) return { available: false, reason: "OUTDATED" };
  // `COMPLETED` без `details` суперечить api.md §8; для експорту це теж «не завершено», бо звіту немає з чого будувати.
  if (analysis.executionStatus !== "COMPLETED" || !analysis.details) return { available: false, reason: "NOT_COMPLETED" };
  if (!analysis.classificationComplete) return { available: false, reason: "CLASSIFICATION_INCOMPLETE" };
  // Тип shared фіксує `schemaVersion: 2`; відповідь новішої схеми перевіряємо під час виконання (api.md §14).
  if ((analysis.details.schemaVersion as number) !== 2) return { available: false, reason: "UNSUPPORTED_SCHEMA" };
  if (!analysis.details.overlapOverviewComplete) return { available: false, reason: "OVERLAP_OVERVIEW_INCOMPLETE" };
  return { available: true };
}

export type RunErrorAction =
  | "STAY"
  | "SHOW_ISSUES"
  | "OFFER_PARTIAL"
  | "CHECK_STATE"
  | "REFETCH_INPUT"
  | "FETCH_ANALYSIS"
  | "SESSION_LOST"
  | "SHOW_MESSAGE";

export interface RunErrorView {
  action: RunErrorAction;
  message: string;
}

/** Реакція на помилку `POST /analysis` лише за отриманим кодом (§6.1). Автоповторів немає. */
export function runErrorView({ status, code }: { status?: number; code?: string }): RunErrorView {
  switch (code) {
    case "PLAN_LIST_NOT_CONFIRMED":
      return { action: "STAY", message: "Спершу підтвердіть перелік дисциплін ІНП." };
    case "INPUT_NOT_READY":
      return { action: "SHOW_ISSUES", message: "Дані ще не готові до аналізу. Усуньте зауваження зі списку." };
    case "INPUT_INCOMPLETE":
      return { action: "OFFER_PARTIAL", message: "Дані неповні. Можна запустити частковий аналіз перевіреної частини." };
    case "ANALYSIS_IN_PROGRESS":
      return { action: "CHECK_STATE", message: "Аналіз уже виконується" };
    case "INPUT_CHANGED_DURING_ANALYSIS":
    case "INPUT_REVISION_MISMATCH":
      return { action: "REFETCH_INPUT", message: "Дані змінилися. Перевірте їх і запустіть аналіз ще раз." };
    case "PRECONDITION_REQUIRED":
      return { action: "REFETCH_INPUT", message: "Не вдалося визначити редакцію даних. Дані оновлено." };
    // Для `POST /analysis` недосяжний; лишено за `api.md` §11 для запитів, що торкаються окремих записів.
    case "RESOURCE_NOT_FOUND":
      return { action: "REFETCH_INPUT", message: "Запис більше не існує. Дані оновлено." };
    case "NETWORK_ERROR":
      return { action: "FETCH_ANALYSIS", message: "Сервер недоступний. Перевіряємо стан аналізу." };
  }
  if (code && LOST_SESSION_CODES.includes(code)) {
    return { action: "SESSION_LOST", message: "Сесію втрачено. Почніть заново." };
  }
  if (status !== undefined && status >= 500) {
    return { action: "FETCH_ANALYSIS", message: "Сталася помилка сервера. Перевіряємо стан аналізу." };
  }
  return { action: "SHOW_MESSAGE", message: "Не вдалося запустити аналіз. Спробуйте ще раз." };
}

interface Catalog {
  disciplines: DisciplineDTO[];
  groups: GroupDTO[];
}

export const disciplineName = (c: Catalog, id: string) => c.disciplines.find((d) => d.id === id)?.name ?? "невідома дисципліна";
export const groupName = (c: Catalog, id: string) => {
  const group = c.groups.find((g) => g.id === id);
  return group ? groupLabel(group) : "невідома група";
};

/** «Дисципліна: група → група» (§6.5). */
export function formatChange(change: GroupChange, catalog: Catalog): string {
  return `${disciplineName(catalog, change.disciplineId)}: ${groupName(catalog, change.fromGroupId)} → ${groupName(catalog, change.toGroupId)}`;
}

/** «Дисципліна: група» (§6.5). */
export function formatCondition(condition: SelectionCondition, catalog: Catalog): string {
  return `${disciplineName(catalog, condition.disciplineId)}: ${groupName(catalog, condition.groupId)}`;
}
