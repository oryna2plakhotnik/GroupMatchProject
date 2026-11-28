import { ApiError, type AnalysisDTO, type AnalysisScope, type Envelope, type InputDTO } from "../api";
import { runErrorView, type RunErrorView } from "./analysisView";

// Сценарій запуску аналізу (epics/05 §6.1–§6.2): без React, щоб його можна було перевірити без DOM.
// Клієнтський таймаут не переривав би серверне обчислення (api.md §13), тому його тут немає.

/** `FULL`, якщо дані повні; інакше перевірена частина (§6.1). Готовність визначає backend. */
export function chooseScope(readiness: InputDTO["readiness"]): AnalysisScope {
  return readiness === "FULL" ? "FULL" : "VERIFIED_SUBSET";
}

/** `STARTING` — сервер ще прокидається (холодний старт); `RUNNING` — відправлено `POST`. */
export type RunPhase = "STARTING" | "RUNNING";

/** Поріг, після якого очікування `GET /health` показується як «Сервер запускається». */
export const COLD_START_THRESHOLD_MS = 1500;

/** Скільки максимум чекаємо `GET /health`: холодний старт має межу, і «здоров'я» не блокує запуск безкінечно. Далі йде `POST`. */
export const HEALTH_TIMEOUT_MS = 60_000;

export interface RunDeps {
  health: () => Promise<unknown>;
  run: (scope: AnalysisScope, revision: number) => Promise<Envelope<AnalysisDTO>>;
  fetchAnalysis: () => Promise<Envelope<AnalysisDTO | null>>;
  onPhase?: (phase: RunPhase) => void;
}

export type RunOutcome = { kind: "RESULT"; analysis: AnalysisDTO } | { kind: "ERROR"; view: RunErrorView };

/**
 * `GET /health` → `POST /analysis`. Помилка здоров'я не блокує запуск: її покаже сам `POST`.
 * Для 5xx і мережевих помилок стан беремо з `GET /analysis` (запис міг уже стати FAILED або RUNNING);
 * автоповторів `POST` немає.
 */
export async function runAnalysisFlow(scope: AnalysisScope, revision: number, deps: RunDeps): Promise<RunOutcome> {
  const timer = setTimeout(() => deps.onPhase?.("STARTING"), COLD_START_THRESHOLD_MS);
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<void>((resolve) => {
      giveUp = setTimeout(resolve, HEALTH_TIMEOUT_MS);
    });
    await Promise.race([deps.health(), timeout]);
  } catch {
    // Недоступність сервера дасть NETWORK_ERROR у POST; тут її не маскуємо й не повторюємо.
  } finally {
    clearTimeout(timer);
    clearTimeout(giveUp);
  }

  deps.onPhase?.("RUNNING");
  try {
    const res = await deps.run(scope, revision);
    return { kind: "RESULT", analysis: res.data };
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError("Не вдалося запустити аналіз.");
    const view = runErrorView({ status: err.status, code: err.code });
    if (view.action !== "FETCH_ANALYSIS") return { kind: "ERROR", view };
    try {
      const current = (await deps.fetchAnalysis()).data;
      // Лише запис цієї редакції даних і не «не розраховано»: інакше `POST` міг не дійти до сервера, і показувати
      // старий чи порожній запис як результат запуску не можна (рев'ю PR #178).
      if (current && current.inputRevision === revision && current.executionStatus !== "NOT_CALCULATED") {
        return { kind: "RESULT", analysis: current };
      }
    } catch {
      // Стан невідомий: показуємо початкову помилку, а не вигадуємо результат.
    }
    return { kind: "ERROR", view };
  }
}
