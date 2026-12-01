import { describe, expect, it } from "vitest";
import { MAX_WEEK_COUNT, MIN_WEEK_COUNT, parseWeekCount, weekCountError } from "./weekCount";

// Рев'ю PR #192: значення поза 1–30 не ігнорується мовчки, а має пояснення; межі збігаються з backend (domain/period.py).
describe("межі кількості тижнів", () => {
  it("збігаються з backend: 1 і 30", () => {
    expect([MIN_WEEK_COUNT, MAX_WEEK_COUNT]).toEqual([1, 30]);
  });
});

describe("parseWeekCount", () => {
  it.each([
    ["1", 1],
    ["14", 14],
    [" 30 ", 30],
  ])("%s → %s", (text, expected) => expect(parseWeekCount(text)).toBe(expected));

  it.each(["", " ", "0", "31", "-1", "1.5", "abc", "1e1", "007x"])("%j → null", (text) =>
    expect(parseWeekCount(text)).toBeNull(),
  );
});

describe("weekCountError", () => {
  it("коректне значення — без помилки", () => expect(weekCountError("14")).toBeNull());
  it("порожнє поле — вимагає значення", () => expect(weekCountError("")).toMatch(/від 1 до 30/));
  it("поза межами — пояснює межі", () => {
    expect(weekCountError("0")).toMatch(/від 1 до 30/);
    expect(weekCountError("31")).toMatch(/від 1 до 30/);
  });
  it("не ціле — пояснює, що потрібне ціле число", () => expect(weekCountError("1.5")).toMatch(/ціле/));
});
