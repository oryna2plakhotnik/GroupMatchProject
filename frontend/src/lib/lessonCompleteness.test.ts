import { describe, expect, it } from "vitest";
import type { LessonDTO } from "../api";
import { hasIncompleteData } from "./lessonCompleteness";

// «Неповні дані» — коли заняттю бракує відомостей, які студент може виправити. Нерозвʼязаний дубль заняття неповним
// не робить: його знімає рішення щодо дубля групи, а не правка заняття.

const lesson = (status: "PLACEABLE" | "UNPLACED", reasons: string[]) =>
  ({ calendarPlacement: { status, reasons } }) as unknown as LessonDTO;

describe("hasIncompleteData", () => {
  it("розміщене заняття повне", () => {
    expect(hasIncompleteData(lesson("PLACEABLE", []))).toBe(false);
  });

  it("заняття без тижнів, дня, часу, належності чи підтвердженого періоду неповне", () => {
    for (const reason of [
      "MISSING_WEEKS",
      "MISSING_DAY",
      "MISSING_TIME",
      "INVALID_TIME",
      "UNRESOLVED_MEMBERSHIP",
      "PERIOD_UNCONFIRMED",
    ]) {
      expect(hasIncompleteData(lesson("UNPLACED", [reason])), reason).toBe(true);
    }
  });

  it("заняття, не розміщене лише через нерозвʼязаний дубль, не вважається неповним", () => {
    expect(hasIncompleteData(lesson("UNPLACED", ["UNRESOLVED_DUPLICATE"]))).toBe(false);
  });

  it("дубль разом з іншою причиною лишає заняття неповним", () => {
    expect(hasIncompleteData(lesson("UNPLACED", ["UNRESOLVED_DUPLICATE", "MISSING_WEEKS"]))).toBe(true);
  });
});
