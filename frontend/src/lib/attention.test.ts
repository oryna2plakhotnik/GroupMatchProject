import { describe, expect, it } from "vitest";
import type { DisciplineDTO } from "../api";
import { needsAttention } from "./attention";

function discipline(over: Partial<DisciplineDTO>): DisciplineDTO {
  return { id: "d1", dataComplete: true, status: "CONFIRMED", ...over } as DisciplineDTO;
}

describe("needsAttention", () => {
  it("підтверджена дисципліна з повними даними й без прогалин не потребує дій", () => {
    expect(needsAttention(discipline({}), [])).toBe(false);
  });

  it("неповні дані потребують дій", () => {
    expect(needsAttention(discipline({ dataComplete: false }), [])).toBe(true);
  });

  it("непідтверджене зіставлення й відсутність у розкладах потребують дій", () => {
    expect(needsAttention(discipline({ status: "NEEDS_MATCHING_CONFIRMATION" }), [])).toBe(true);
    expect(needsAttention(discipline({ status: "NOT_FOUND_IN_SCHEDULE" }), [])).toBe(true);
  });

  it("підтверджена відсутність занять не вважається браком даних", () => {
    expect(needsAttention(discipline({ status: "NO_SCHEDULED_CLASSES" }), [])).toBe(false);
  });

  it("згадка дисципліни в переліку прогалин потребує дій; чужа прогалина — ні", () => {
    expect(needsAttention(discipline({}), [{ disciplineId: "d1" }])).toBe(true);
    expect(needsAttention(discipline({}), [{ disciplineId: "d2" }, { disciplineId: null }])).toBe(false);
  });

  it("нерозміщений запис розкладу цієї дисципліни потребує дій, навіть без згадки в issues; запис без дисципліни — ні", () => {
    expect(needsAttention(discipline({}), [], [{ disciplineId: "d1" }])).toBe(true);
    expect(needsAttention(discipline({}), [], [{ disciplineId: "d2" }, { disciplineId: null }])).toBe(false);
  });
});
