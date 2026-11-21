import { describe, expect, it } from "vitest";
import { LESSON_DURATION_MIN, LESSON_START_PRESETS, addMinutes } from "./lessonTime";

// Очікування виведено зі специфікації: docs/epics/08-data-corrections.md §6.7.

describe("типові початки пар", () => {
  it("містять сім значень зі специфікації за зростанням", () => {
    expect([...LESSON_START_PRESETS]).toEqual(["08:30", "10:00", "11:40", "13:30", "15:00", "16:30", "18:00"]);
  });

  it("стандартна тривалість пари — 80 хв", () => {
    expect(LESSON_DURATION_MIN).toBe(80);
  });
});

describe("addMinutes: кінець = початок + 80 хв", () => {
  it.each([
    ["08:30", "09:50"],
    ["10:00", "11:20"],
    ["11:40", "13:00"],
    ["13:30", "14:50"],
    ["15:00", "16:20"],
    ["16:30", "17:50"],
    ["18:00", "19:20"],
  ])("%s → %s", (start, end) => {
    expect(addMinutes(start, 80)).toBe(end);
  });

  it("підставляє кінець, якщо він рівно 23:59", () => {
    expect(addMinutes("22:39", 80)).toBe("23:59");
  });
});

describe("addMinutes: кінець не підставляється", () => {
  it("якщо початок плюс 80 хв перевищує 23:59", () => {
    expect(addMinutes("22:40", 80)).toBeNull();
    expect(addMinutes("23:59", 80)).toBeNull();
  });

  it.each(["", "abc", "24:00", "10:60"])("якщо початок %j не є коректним часом HH:MM", (start) => {
    expect(addMinutes(start, 80)).toBeNull();
  });
});
