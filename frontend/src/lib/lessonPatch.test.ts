import { describe, expect, it } from "vitest";
import type { LessonDTO } from "../api";
import { lessonPatch, weeksToInput } from "./corrections";

const lesson = {
  type: "PRACTICE",
  day: 3,
  startTime: "10:00",
  endTime: "11:20",
  weeks: [1, 2, 3, 5],
  groupIds: ["g1", "g2"],
} as unknown as LessonDTO;
const same = { day: 3, startTime: "10:00", endTime: "11:20", weeks: [1, 2, 3, 5], groupIds: ["g2", "g1"] };

describe("weeksToInput (зворотне до parseWeeks)", () => {
  it("стискає діапазони без пробілів", () => {
    expect(weeksToInput([1, 2, 3, 5])).toBe("1-3,5");
    expect(weeksToInput([4])).toBe("4");
    expect(weeksToInput([1, 2])).toBe("1-2");
  });
});

describe("lessonPatch (лише змінені поля)", () => {
  it("без змін — порожній PATCH", () => {
    expect(lessonPatch(lesson, same)).toEqual({});
  });
  it("порядок груп не є зміною", () => {
    expect(lessonPatch(lesson, { ...same, groupIds: ["g2", "g1"] })).toEqual({});
  });
  it("змінені тижні й час потрапляють у PATCH, решта — ні", () => {
    expect(lessonPatch(lesson, { ...same, weeks: [1, 3], startTime: "11:40" })).toEqual({
      weeks: [1, 3],
      startTime: "11:40",
    });
  });
  it("змінений склад груп потрапляє в PATCH", () => {
    expect(lessonPatch(lesson, { ...same, groupIds: ["g1"] })).toEqual({ groupIds: ["g1"] });
  });
});
