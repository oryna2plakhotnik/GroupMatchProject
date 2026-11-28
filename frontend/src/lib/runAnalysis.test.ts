import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { compatible, compatibleCatalog, failedInternal, inputFor, running } from "../dev/fixtures/analysis";
import { chooseScope, runAnalysisFlow, type RunDeps } from "./runAnalysis";

// Сценарій запуску (epics/05 §6.1–§6.2): scope за readiness, GET /health перед POST, помилки лише за отриманим кодом,
// резервний GET /analysis для 5xx і мережевих помилок. Автоповторів немає; POST ніколи не виконується без виклику.

describe("chooseScope", () => {
  it("FULL лише за readiness = FULL", () => {
    expect(chooseScope("FULL")).toBe("FULL");
  });
  it("PARTIAL і EMPTY дають VERIFIED_SUBSET", () => {
    expect(chooseScope("PARTIAL")).toBe("VERIFIED_SUBSET");
    expect(chooseScope("EMPTY")).toBe("VERIFIED_SUBSET");
  });
  it("readiness береться з InputDTO без власних обчислень", () => {
    expect(chooseScope(inputFor(compatibleCatalog, "PARTIAL").readiness)).toBe("VERIFIED_SUBSET");
  });
});

const envelope = <T>(data: T) => ({ data, meta: { inputRevision: 7 } }) as never;

function deps(over: Partial<RunDeps> = {}): RunDeps & { phases: string[] } {
  const phases: string[] = [];
  return {
    phases,
    health: vi.fn(async () => ({}) as never),
    run: vi.fn(async () => envelope(compatible)),
    fetchAnalysis: vi.fn(async () => envelope(compatible)),
    onPhase: (p) => phases.push(p),
    ...over,
  };
}

describe("runAnalysisFlow", () => {
  it("health → POST: фаза RUNNING починається перед POST, результат — з відповіді 200", async () => {
    const d = deps();
    const out = await runAnalysisFlow("FULL", 7, d);
    expect(out).toEqual({ kind: "RESULT", analysis: compatible });
    expect(d.run).toHaveBeenCalledWith("FULL", 7);
    expect(d.phases[d.phases.length - 1]).toBe("RUNNING");
    expect(d.fetchAnalysis).not.toHaveBeenCalled();
  });

  it("недоступний health не блокує POST (його помилку дасть сам запит)", async () => {
    const d = deps({ health: vi.fn(async () => Promise.reject(new ApiError("x", undefined, "NETWORK_ERROR"))) });
    const out = await runAnalysisFlow("FULL", 7, d);
    expect(out.kind).toBe("RESULT");
    expect(d.run).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["PLAN_LIST_NOT_CONFIRMED", 409, "STAY"],
    ["INPUT_NOT_READY", 409, "SHOW_ISSUES"],
    ["INPUT_INCOMPLETE", 409, "OFFER_PARTIAL"],
    ["ANALYSIS_IN_PROGRESS", 409, "CHECK_STATE"],
    ["INPUT_CHANGED_DURING_ANALYSIS", 409, "REFETCH_INPUT"],
    ["INPUT_REVISION_MISMATCH", 412, "REFETCH_INPUT"],
  ])("%s (%i) → дія %s без запиту GET /analysis і без повтору", async (code, status, action) => {
    const d = deps({ run: vi.fn(async () => Promise.reject(new ApiError("m", status, code))) });
    const out = await runAnalysisFlow("FULL", 7, d);
    expect(out).toMatchObject({ kind: "ERROR", view: { action } });
    expect(d.run).toHaveBeenCalledTimes(1);
    expect(d.fetchAnalysis).not.toHaveBeenCalled();
  });

  it("500 INTERNAL_ERROR → GET /analysis і показ записаного стану FAILED", async () => {
    const d = deps({
      run: vi.fn(async () => Promise.reject(new ApiError("m", 500, "INTERNAL_ERROR"))),
      fetchAnalysis: vi.fn(async () => envelope(failedInternal)),
    });
    const out = await runAnalysisFlow("FULL", 7, d);
    expect(out).toEqual({ kind: "RESULT", analysis: failedInternal });
    expect(d.run).toHaveBeenCalledTimes(1);
  });

  it("мережева помилка → GET /analysis; RUNNING повертається як результат, а не помилка", async () => {
    const d = deps({
      run: vi.fn(async () => Promise.reject(new ApiError("m", undefined, "NETWORK_ERROR"))),
      fetchAnalysis: vi.fn(async () => envelope(running)),
    });
    expect(await runAnalysisFlow("FULL", 7, d)).toEqual({ kind: "RESULT", analysis: running });
  });

  it("резервний GET /analysis теж невдалий або порожній → ERROR, без вигаданого результату", async () => {
    const failing = deps({
      run: vi.fn(async () => Promise.reject(new ApiError("m", 503))),
      fetchAnalysis: vi.fn(async () => Promise.reject(new ApiError("m", undefined, "NETWORK_ERROR"))),
    });
    expect((await runAnalysisFlow("FULL", 7, failing)).kind).toBe("ERROR");
    const empty = deps({
      run: vi.fn(async () => Promise.reject(new ApiError("m", 503))),
      fetchAnalysis: vi.fn(async () => envelope(null)),
    });
    expect((await runAnalysisFlow("FULL", 7, empty)).kind).toBe("ERROR");
  });

  it("втрачена сесія → SESSION_LOST без GET /analysis", async () => {
    const d = deps({ run: vi.fn(async () => Promise.reject(new ApiError("m", 401, "SESSION_EXPIRED"))) });
    expect(await runAnalysisFlow("FULL", 7, d)).toMatchObject({ kind: "ERROR", view: { action: "SESSION_LOST" } });
    expect(d.fetchAnalysis).not.toHaveBeenCalled();
  });
});
