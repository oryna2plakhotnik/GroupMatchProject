import { describe, expect, it } from "vitest";
import type { LessonDTO } from "../api";
import { lessonPatch } from "./corrections";

// Невідомі день, час і тижні не заповнюються припущеннями (AGENTS §6): у PATCH потрапляє лише те, що ввів студент.
const unknown = { type: "PRACTICE", day: null, startTime: null, endTime: null, weeks: null, groupIds: ["g1"] } as unknown as LessonDTO;
const blank = { day: null, startTime: "", endTime: "", weeks: null, groupIds: ["g1"] };

describe("lessonPatch для заняття з невідомими координатами", () => {
  it("нічого не введено — порожній PATCH, вигаданих значень немає", () => {
    expect(lessonPatch(unknown, blank)).toEqual({});
  });
  it("введено лише тижні — у PATCH лише тижні", () => {
    expect(lessonPatch(unknown, { ...blank, weeks: [1, 2] })).toEqual({ weeks: [1, 2] });
  });
  it("введено день і час — вони й потрапляють", () => {
    expect(lessonPatch(unknown, { ...blank, day: 2, startTime: "10:00", endTime: "11:20" })).toEqual({
      day: 2,
      startTime: "10:00",
      endTime: "11:20",
    });
  });
});
