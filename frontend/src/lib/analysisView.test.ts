import { describe, expect, it } from "vitest";
import {
  INPUT_REVISION,
  compatible,
  compatibleCatalog,
  failedInternal,
  failedInterrupted,
  inputFor,
  noSolution,
  notCalculated,
  partial,
  partialNoSolution,
  running,
  timedOut,
  timedOutSetFound,
  timedOutSetFoundPartial,
} from "../dev/fixtures/analysis";
import type { AnalysisDTO } from "../api";
import { exportAvailability, formatChange, formatCondition, overallStatus, resultValidity, runErrorView, toCalendarSource } from "./analysisView";

// Правила — `docs/epics/05-results-calendar.md` §6.1, §6.3, §6.4; `api.md` §14; `overview.md` §5.1.

const REV = INPUT_REVISION;

describe("resultValidity (§6.3)", () => {
  it("NONE, якщо запису ще немає", () => {
    expect(resultValidity(null, REV)).toBe("NONE");
  });

  it("VALID для COMPLETED, TIMED_OUT і FAILED поточної редакції", () => {
    for (const a of [compatible, noSolution, partial, timedOut, failedInterrupted, failedInternal]) {
      expect(resultValidity(a, REV)).toBe("VALID");
    }
  });

  it("STALE за невідповідності ревізії, навіть для COMPLETED", () => {
    expect(resultValidity(compatible, REV + 1)).toBe("STALE");
    expect(resultValidity(timedOut, REV - 1)).toBe("STALE");
  });

  it("NOT_CALCULATED — окремий нормальний стан", () => {
    expect(resultValidity(notCalculated, REV)).toBe("NOT_CALCULATED");
  });

  it("RUNNING поточної редакції — окремий стан, а іншої редакції — STALE", () => {
    expect(resultValidity(running, REV)).toBe("RUNNING");
    expect(resultValidity(running, REV + 1)).toBe("STALE");
  });
});

describe("overallStatus (§6.4, §6.10)", () => {
  it("COMPLETED, FULL, сумісний вибір", () => {
    expect(overallStatus(compatible)).toMatchObject({ kind: "COMPATIBLE", title: "Сумісний вибір знайдено", tone: "ok" });
  });

  it("COMPLETED, FULL, немає рішення: не червоний", () => {
    const s = overallStatus(noSolution);
    expect(s).toMatchObject({ kind: "NO_SOLUTION", title: "Сумісного рішення немає" });
    expect(s.tone).not.toBe("err");
    expect(s.description).toBe("За поточних даних немає повної комбінації без накладок");
  });

  it("COMPLETED, PARTIAL — «Частковий аналіз»", () => {
    expect(overallStatus(partial)).toMatchObject({ kind: "PARTIAL", title: "Частковий аналіз", tone: "warn" });
  });

  it("PARTIAL + NO_COMPATIBLE_SOLUTION не називається «Сумісного рішення немає»", () => {
    const s = overallStatus(partialNoSolution);
    expect(s.kind).toBe("PARTIAL");
    expect(s.title).toBe("Частковий аналіз");
    expect(s.title).not.toBe("Сумісного рішення немає");
    expect(s.tone).toBe("warn");
    expect(s.description).toBe(
      "У перевіреній частині спільного сумісного варіанта немає. Це не доводить відсутності рішення для всього ІНП.",
    );
  });

  it("TIMED_OUT — warn, не err; таймаут не доводить відсутності рішення", () => {
    const s = overallStatus(timedOut);
    expect(s).toMatchObject({ kind: "TIMED_OUT", title: "Не вдалося завершити аналіз", tone: "warn" });
    expect(s.description).toContain("не доводить відсутності рішення");
  });

  it("TIMED_OUT із доведеним набором повідомляє про нього окремо", () => {
    const s = overallStatus(timedOutSetFound);
    expect(s.kind).toBe("TIMED_OUT_SET_FOUND");
    expect(s.description).toContain("Сумісний набір існує, категоризацію не завершено");
  });

  it("FAILED — єдиний стан із тоном err; повідомлення — з error.message", () => {
    for (const a of [failedInterrupted, failedInternal]) {
      expect(a.error).not.toBeNull();
      const s = overallStatus(a);
      expect(s).toMatchObject({ kind: "FAILED", title: "Не вдалося виконати аналіз", tone: "err" });
      expect(s.description).toBe(a.error?.message);
    }
    for (const a of [compatible, noSolution, partial, timedOut, running, notCalculated]) {
      expect(overallStatus(a).tone).not.toBe("err");
    }
  });

  it("RUNNING і NOT_CALCULATED", () => {
    expect(overallStatus(running)).toMatchObject({ kind: "RUNNING", title: "Аналіз уже виконується", tone: "neu" });
    expect(overallStatus(notCalculated).kind).toBe("NOT_CALCULATED");
  });
});

describe("межі висновків у описах статусів (рев'ю Т1, В1)", () => {
  it("COMPATIBLE: це не вибір за студента", () => {
    expect(overallStatus(compatible).description).toContain("не вибір за студента");
  });

  it("PARTIAL: висновок лише для перевіреної частини", () => {
    expect(overallStatus(partial).description).toContain("лише перевіреної частини");
  });

  it("TIMED_OUT із доведеним набором за PARTIAL зберігає межу перевіреної частини", () => {
    expect(overallStatus(timedOutSetFound).description).not.toContain("перевіреної частини");
    const s = overallStatus(timedOutSetFoundPartial);
    expect(s.kind).toBe("TIMED_OUT_SET_FOUND");
    expect(s.description).toContain("Сумісний набір існує, категоризацію не завершено");
    expect(s.description).toContain("лише перевіреної частини");
  });

  it("COMPLETED без доведеного висновку не називається сумісним вибором", () => {
    const s = overallStatus({ ...compatible, outcome: "UNDETERMINED" });
    expect(s).toMatchObject({ kind: "UNDETERMINED", tone: "neu" });
    expect(s.title).not.toBe("Сумісний вибір знайдено");
  });
});

describe("toCalendarSource (overview.md §5.1)", () => {
  const input = inputFor(compatibleCatalog);

  it("для чинного COMPLETED бере каталог і перетини результату", () => {
    const src = toCalendarSource(input, compatible, REV);
    expect(src.kind).toBe("ANALYSIS");
    expect(src.lessons).toEqual(compatible.details?.catalog.lessons);
    expect(src.overlaps).toEqual(compatible.details?.calendarOverlaps);
    expect(src.overlapOverviewComplete).toBe(true);
  });

  it("так само для результату без рішення й часткового: каталог і перетини результату", () => {
    for (const a of [noSolution, partial]) {
      const src = toCalendarSource(input, a, REV);
      expect(src.kind).toBe("ANALYSIS");
      expect(src.lessons).toEqual(a.details?.catalog.lessons);
      expect(src.overlaps).toEqual(a.details?.calendarOverlaps);
    }
  });

  it("за TIMED_OUT бере InputDTO без позначок перетинів", () => {
    const src = toCalendarSource(input, timedOutSetFound, REV);
    expect(src.kind).toBe("INPUT");
    expect(src.lessons).toEqual(input.lessons);
    expect(src.overlaps).toBeNull();
  });

  it("за застарілої редакції каталоги й позначки не змішуються", () => {
    const src = toCalendarSource(input, compatible, REV + 1);
    expect(src.kind).toBe("INPUT");
    expect(src.overlaps).toBeNull();
    expect(src.lessons).toEqual(input.lessons);
  });

  it("без результату, за RUNNING, NOT_CALCULATED і FAILED — лише InputDTO", () => {
    for (const a of [null, running, notCalculated, failedInternal]) {
      const src = toCalendarSource(input, a, REV);
      expect(src.kind).toBe("INPUT");
      expect(src.overlaps).toBeNull();
    }
  });
});

describe("exportAvailability (api.md §14)", () => {
  it("доступний для завершеного чинного результату: повного, без рішення й часткового", () => {
    for (const a of [compatible, noSolution, partial]) {
      expect(exportAvailability(a, REV)).toEqual({ available: true });
    }
  });

  it("недоступний без результату, за застарілої редакції й незавершених станів", () => {
    expect(exportAvailability(null, REV)).toEqual({ available: false, reason: "NO_RESULT" });
    expect(exportAvailability(compatible, REV + 1)).toEqual({ available: false, reason: "OUTDATED" });
    for (const a of [timedOut, timedOutSetFound, failedInternal, running, notCalculated]) {
      expect(exportAvailability(a, REV)).toMatchObject({ available: false, reason: "NOT_COMPLETED" });
    }
  });

  it("недоступний, якщо категоризацію або огляд перетинів не завершено", () => {
    const unclassified: AnalysisDTO = { ...compatible, classificationComplete: false };
    expect(exportAvailability(unclassified, REV)).toEqual({ available: false, reason: "CLASSIFICATION_INCOMPLETE" });
    const noOverview: AnalysisDTO = {
      ...compatible,
      details: compatible.details && { ...compatible.details, overlapOverviewComplete: false },
    };
    expect(exportAvailability(noOverview, REV)).toEqual({ available: false, reason: "OVERLAP_OVERVIEW_INCOMPLETE" });
  });

  it("недоступний за іншої schemaVersion, ніж 2 (api.md §14)", () => {
    // Тип shared фіксує `schemaVersion: 2`, тому інше значення моделюємо приведенням: так виглядала б відповідь новішої схеми.
    // Виняток із заборони приведень типів: інакше стан «новіша схема» не змоделювати.
    const otherSchema = {
      ...compatible,
      details: compatible.details && { ...compatible.details, schemaVersion: 3 as unknown as 2 },
    } satisfies AnalysisDTO;
    expect(exportAvailability(otherSchema, REV)).toEqual({ available: false, reason: "UNSUPPORTED_SCHEMA" });
  });
});

describe("runErrorView (§6.1)", () => {
  it("PLAN_LIST_NOT_CONFIRMED лишає на /check", () => {
    expect(runErrorView({ status: 409, code: "PLAN_LIST_NOT_CONFIRMED" }).action).toBe("STAY");
  });

  it("INPUT_NOT_READY показує перелік issues", () => {
    expect(runErrorView({ status: 409, code: "INPUT_NOT_READY" }).action).toBe("SHOW_ISSUES");
  });

  it("INPUT_NOT_READY пояснює, чого бракує: хоча б одна дисципліна з підтвердженою групою та заняттями", () => {
    // Зауважень у списку може не бути (наприклад, усі дисципліни без планових занять), тож «усуньте зауваження» не годиться.
    const { message } = runErrorView({ status: 409, code: "INPUT_NOT_READY" });
    expect(message).toMatch(/хоча б одна/);
    expect(message).toMatch(/групою та заняттями/);
    expect(message).toMatch(/без планових занять/);
    expect(message).not.toMatch(/зауваження/);
  });

  it("INPUT_INCOMPLETE пропонує частковий аналіз", () => {
    expect(runErrorView({ status: 409, code: "INPUT_INCOMPLETE" }).action).toBe("OFFER_PARTIAL");
  });

  it("ANALYSIS_IN_PROGRESS не запускає повторно, а пропонує перевірити стан", () => {
    expect(runErrorView({ status: 409, code: "ANALYSIS_IN_PROGRESS" })).toMatchObject({
      action: "CHECK_STATE",
      message: "Аналіз уже виконується",
    });
  });

  it("зміна входу — перечитати GET /input без автоповтору", () => {
    expect(runErrorView({ status: 409, code: "INPUT_CHANGED_DURING_ANALYSIS" }).action).toBe("REFETCH_INPUT");
    expect(runErrorView({ status: 412, code: "INPUT_REVISION_MISMATCH" }).action).toBe("REFETCH_INPUT");
  });

  it("500 INTERNAL_ERROR, інші 5xx і мережева помилка — уточнити стан через GET /analysis", () => {
    expect(runErrorView({ status: 500, code: "INTERNAL_ERROR" }).action).toBe("FETCH_ANALYSIS");
    expect(runErrorView({ status: 502 }).action).toBe("FETCH_ANALYSIS");
    expect(runErrorView({ status: 503 }).action).toBe("FETCH_ANALYSIS");
    expect(runErrorView({ code: "NETWORK_ERROR" }).action).toBe("FETCH_ANALYSIS");
  });

  it("втрачена сесія (LOST_SESSION_CODES) — окрема дія, без повтору", () => {
    // Статуси — api.md §2 «Доступ» і §11 (401/403 у контракті немає).
    const lost: [string, number][] = [
      ["SESSION_REQUIRED", 400],
      ["INVALID_SESSION_ID", 400],
      ["SESSION_NOT_FOUND", 404],
      ["SESSION_EXPIRED", 410],
    ];
    for (const [code, status] of lost) {
      expect(runErrorView({ status, code }).action).toBe("SESSION_LOST");
    }
  });

  it("428 PRECONDITION_REQUIRED — отримати чинну ревізію (api.md §11)", () => {
    expect(runErrorView({ status: 428, code: "PRECONDITION_REQUIRED" }).action).toBe("REFETCH_INPUT");
  });

  it("404 RESOURCE_NOT_FOUND — оновити вхід (api.md §11)", () => {
    expect(runErrorView({ status: 404, code: "RESOURCE_NOT_FOUND" }).action).toBe("REFETCH_INPUT");
  });

  it("невідомий код 4xx показується повідомленням і не повторюється", () => {
    expect(runErrorView({ status: 400, code: "SOMETHING_NEW" }).action).toBe("SHOW_MESSAGE");
  });

  it("кожна дія має непорожній текст", () => {
    for (const code of ["PLAN_LIST_NOT_CONFIRMED", "INPUT_NOT_READY", "INPUT_INCOMPLETE", "INPUT_REVISION_MISMATCH", "NETWORK_ERROR"]) {
      expect(runErrorView({ code }).message.length).toBeGreaterThan(0);
    }
  });
});

describe("формат змін і умов пакета (§6.5)", () => {
  const { disciplines, groups } = compatibleCatalog;

  it("«Дисципліна: група → група»", () => {
    const [change] = compatible.details?.linkedPackages[0].changes ?? [];
    expect(formatChange(change, { disciplines, groups })).toBe("Дисципліна А: А1 → А2");
  });

  it("умова — «Дисципліна: група»", () => {
    const [condition] = compatible.details?.linkedPackages[0].conditions ?? [];
    expect(formatCondition(condition, { disciplines, groups })).toBe("Дисципліна Г: Г1");
  });
});
