import { describe, expect, it, vi } from "vitest";
import { whenIdle } from "./busyGuard";

// Рев'ю: «Скасувати»/підтвердження діалогу заміни не діють, поки триває запит (він уже в дорозі й його не зупинити).
describe("whenIdle", () => {
  it("під час busy не викликає дію", () => {
    const run = vi.fn();
    whenIdle(true, run)();
    expect(run).not.toHaveBeenCalled();
  });
  it("без busy викликає дію з аргументами", () => {
    const run = vi.fn();
    whenIdle(false, run)("a", 1);
    expect(run).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith("a", 1);
  });
});
