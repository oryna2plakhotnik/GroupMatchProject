import { describe, expect, it, vi } from "vitest";
import { submitUnlessBusy } from "./busyGuard";

// Рев'ю PR #191: `aria-disabled` на кнопці не блокує submit форми (Enter у полі): гарантію дає перевірка в обробнику.
describe("submitUnlessBusy", () => {
  it("під час busy не запускає дію, але скасовує нативний submit", () => {
    const event = { preventDefault: vi.fn() };
    const run = vi.fn();
    expect(submitUnlessBusy(true, event, run)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it("без busy запускає дію один раз і теж скасовує нативний submit", () => {
    const event = { preventDefault: vi.fn() };
    const run = vi.fn();
    expect(submitUnlessBusy(false, event, run)).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });
});
