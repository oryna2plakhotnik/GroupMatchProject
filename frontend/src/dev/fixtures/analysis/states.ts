// МОК для розробки — не результат аналізу. Стани без `details` (api.md §8, §9.3).
import type { AnalysisDTO } from "../../../api";
import { withoutDetails } from "./builders";

export const notCalculated = withoutDetails("mock-not-calculated", { executionStatus: "NOT_CALCULATED" }) satisfies AnalysisDTO;

export const running = withoutDetails("mock-running", { executionStatus: "RUNNING" }) satisfies AnalysisDTO;

/** Таймаут без доведеного набору: `details = null`, `calculatedAt = null` (api.md §9.3). */
export const timedOut = withoutDetails("mock-timed-out", { executionStatus: "TIMED_OUT", coverage: "FULL" }) satisfies AnalysisDTO;

/** Таймаут, коли існування сумісного набору вже доведено, а категоризацію не завершено. */
export const timedOutSetFound = withoutDetails("mock-timed-out-found", {
  executionStatus: "TIMED_OUT",
  coverage: "FULL",
  outcome: "COMPATIBLE_SELECTION_FOUND",
}) satisfies AnalysisDTO;

/** Таймаут із доведеним набором за частковими даними: межа «лише перевіреної частини» зберігається. */
export const timedOutSetFoundPartial = withoutDetails("mock-timed-out-found-partial", {
  executionStatus: "TIMED_OUT",
  coverage: "PARTIAL",
  outcome: "COMPATIBLE_SELECTION_FOUND",
}) satisfies AnalysisDTO;

export const failedInterrupted = withoutDetails("mock-failed-interrupted", {
  executionStatus: "FAILED",
  error: { code: "ANALYSIS_INTERRUPTED", message: "Аналіз перервано. Дані збережено, запустіть його ще раз.", details: [] },
}) satisfies AnalysisDTO;

export const failedInternal = withoutDetails("mock-failed-internal", {
  executionStatus: "FAILED",
  error: { code: "INTERNAL_ERROR", message: "Внутрішня помилка сервера. Дані збережено, спробуйте ще раз.", details: [] },
}) satisfies AnalysisDTO;
