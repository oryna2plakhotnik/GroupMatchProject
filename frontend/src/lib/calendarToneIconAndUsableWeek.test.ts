import { describe, expect, it } from "vitest";
import { lesson } from "../dev/fixtures/analysis/builders";
import { hasUsableWeek, placementIssues, visibleDays } from "./calendarLayout";
import { toneIcon } from "./calendarView";

// Третє рев'ю PR #181 (Renata): тон `internal` має власну іконку (не лише колір), а предикат придатних тижнів — один.
describe("toneIcon", () => {
  it("тони plain і ok без іконки (зелена галочка прибрана); решта мають іконку; internal відрізняється від neu і warn", () => {
    expect(toneIcon("plain")).toBeNull();
    expect(toneIcon("ok")).toBeNull();
    expect(toneIcon("warn")?.name).toBe("alert");
    expect(toneIcon("neu")?.name).toBe("dashed");
    const internal = toneIcon("internal");
    expect(internal).not.toBeNull();
    expect(internal?.name).not.toBe(toneIcon("neu")?.name);
    expect(internal?.name).not.toBe(toneIcon("warn")?.name);
  });
});

describe("hasUsableWeek — спільний предикат", () => {
  const l = (weeks: number[] | null) => lesson({ id: "x", disciplineId: "d", groupIds: ["g"], day: 6, weeks });
  it("придатні тижні лише цілі в 1..weekCount", () => {
    expect(hasUsableWeek(l([1]), 14)).toBe(true);
    expect(hasUsableWeek(l([14]), 14)).toBe(true);
    expect(hasUsableWeek(l([15]), 14)).toBe(false);
    expect(hasUsableWeek(l([0]), 14)).toBe(false);
    expect(hasUsableWeek(l([1.5]), 14)).toBe(false);
    expect(hasUsableWeek(l([]), 14)).toBe(false);
    expect(hasUsableWeek(l(null), 14)).toBe(false);
  });
  it("placementIssues і visibleDays узгоджені: заняття або в проблемах, або дає колонку вихідного", () => {
    for (const weeks of [null, [], [30], [0], [1.5], [3], [1, 99]]) {
      const lessons = [l(weeks)];
      const inIssues = placementIssues(lessons, 14).length > 0;
      const gives = visibleDays(lessons, 14).includes(6);
      expect(inIssues).toBe(!gives);
    }
  });
});
