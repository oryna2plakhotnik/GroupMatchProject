import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { compatible, failedInternal, notCalculated, running } from "../dev/fixtures/analysis";
import { runAnalysisFlow } from "./runAnalysis";

// Рев'ю PR #178, п. 1: резервний GET /analysis після 5xx/мережі не видає чужий запис за результат запуску.
// Фікстури мають inputRevision = 7.

const flow = (fallback: unknown, revision = 7) =>
  runAnalysisFlow("FULL", revision, {
    health: async () => ({}),
    run: vi.fn(async () => Promise.reject(new ApiError("m", undefined, "NETWORK_ERROR"))),
    fetchAnalysis: vi.fn(async () => ({ data: fallback, meta: { inputRevision: revision } }) as never),
  });

describe("runAnalysisFlow: резервний GET /analysis", () => {
  it("NOT_CALCULATED → показується початкова помилка (POST міг не дійти до сервера)", async () => {
    expect(await flow(notCalculated)).toMatchObject({ kind: "ERROR", view: { action: "FETCH_ANALYSIS" } });
  });

  it("запис іншої редакції даних → помилка, а не результат", async () => {
    expect((await flow(compatible, 8)).kind).toBe("ERROR");
  });

  it("запис цієї редакції зі станом RUNNING або FAILED → результат", async () => {
    expect(await flow(running)).toEqual({ kind: "RESULT", analysis: running });
    expect(await flow(failedInternal)).toEqual({ kind: "RESULT", analysis: failedInternal });
  });
});
