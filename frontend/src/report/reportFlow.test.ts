import { describe, expect, it } from "vitest";
import { compatible, notCalculated } from "../dev/fixtures/analysis";
import type { AnalysisDTO } from "../api";
import { exportBlockedMessage, isSameResult, reportFileName } from "./reportFlow";

// Умови й повідомлення `/report`: `docs/epics/06-intro-export.md` §6.4, §6.7; `api.md` §14.

describe("reportFileName", () => {
  it("groupmatch-zvit-<семестр>-<YYYY-MM-DD>.html без ідентифікаторів", () => {
    expect(reportFileName("AUTUMN", new Date(2026, 10, 30, 23, 59))).toBe("groupmatch-zvit-autumn-2026-11-30.html");
    expect(reportFileName("SUMMER", new Date(2026, 0, 5))).toBe("groupmatch-zvit-summer-2026-01-05.html");
  });
});

describe("isSameResult", () => {
  it("true лише за однакових id, inputRevision і calculatedAt", () => {
    expect(isSameResult(compatible, { ...compatible })).toBe(true);
    const change = (patch: Partial<AnalysisDTO>) => ({ ...compatible, ...patch });
    expect(isSameResult(compatible, change({ id: "інший" }))).toBe(false);
    expect(isSameResult(compatible, change({ inputRevision: compatible.inputRevision + 1 }))).toBe(false);
    expect(isSameResult(compatible, change({ calculatedAt: "2030-01-01T00:00:00.000Z" }))).toBe(false);
    expect(isSameResult(compatible, notCalculated)).toBe(false);
  });
});

describe("exportBlockedMessage", () => {
  it("застаріла редакція — просить запустити аналіз ще раз", () => {
    expect(exportBlockedMessage("OUTDATED")).toBe("Дані змінено — запустіть аналіз ще раз");
  });

  it("незавершений аналіз — звіт лише для завершеного", () => {
    for (const reason of ["NO_RESULT", "NOT_COMPLETED", "CLASSIFICATION_INCOMPLETE", "OVERLAP_OVERVIEW_INCOMPLETE", "UNSUPPORTED_SCHEMA"] as const) {
      expect(exportBlockedMessage(reason)).toBe("Підсумковий звіт формується лише для завершеного аналізу");
    }
  });
});
