import { describe, expect, it } from "vitest";
import { clampWeek } from "./calendarLayout";

// Рев'ю PR #181 (P3): стан тижня не лишається поза межами після зміни джерела з іншим effectiveWeekCount.
describe("clampWeek", () => {
  it("лишає тиждень у межах 1..weekCount без змін", () => {
    expect(clampWeek(1, 15)).toBe(1);
    expect(clampWeek(7, 15)).toBe(7);
    expect(clampWeek(15, 15)).toBe(15);
  });

  it("стискає до нового максимуму, коли тижнів стало менше", () => {
    expect(clampWeek(15, 6)).toBe(6);
  });

  it("не піднімається назад сам: після стискання й збільшення лишається на стисненому значенні", () => {
    const shrunk = clampWeek(15, 6);
    expect(clampWeek(shrunk, 15)).toBe(6);
  });

  it("захищає від нуля, від'ємних, дробових і нечислових значень, а також від weekCount < 1", () => {
    expect(clampWeek(0, 10)).toBe(1);
    expect(clampWeek(-3, 10)).toBe(1);
    expect(clampWeek(2.9, 10)).toBe(2);
    expect(clampWeek(Number.NaN, 10)).toBe(1);
    expect(clampWeek(5, 0)).toBe(1);
  });
});
