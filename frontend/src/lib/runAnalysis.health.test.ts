import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compatible } from "../dev/fixtures/analysis";
import { HEALTH_TIMEOUT_MS, runAnalysisFlow } from "./runAnalysis";

// Рев'ю PR #178: `GET /health`, що не відповідає, не має блокувати запуск необмежено довго.

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("runAnalysisFlow: межа очікування /health", () => {
  it("після HEALTH_TIMEOUT_MS іде POST, навіть якщо health не відповів", async () => {
    const run = vi.fn(async () => ({ data: compatible, meta: { inputRevision: 7 } }) as never);
    const pending = runAnalysisFlow("FULL", 7, {
      health: () => new Promise(() => {}),
      run,
      fetchAnalysis: vi.fn(),
    });
    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS - 1);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ kind: "RESULT", analysis: compatible });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("швидка відповідь health не залишає таймерів", async () => {
    await runAnalysisFlow("FULL", 7, {
      health: async () => ({}),
      run: async () => ({ data: compatible, meta: { inputRevision: 7 } }) as never,
      fetchAnalysis: vi.fn(),
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});
