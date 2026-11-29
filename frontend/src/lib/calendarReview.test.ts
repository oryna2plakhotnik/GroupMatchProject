import { describe, expect, it } from "vitest";
import { discipline, group, lesson, overlap } from "../dev/fixtures/analysis/builders";
import { PLACEABLE_UNUSABLE_TEXT } from "./analysisLabels";
import type { CalendarSource } from "./analysisView";
import { visibleDays } from "./calendarLayout";
import {
  eventAriaLabel,
  feasibleLabel,
  lessonTone,
  overlapKey,
  type CalendarContext,
} from "./calendarView";

// Повторне рев'ю PR #181 (Renata): межі висновку в сітці, внутрішня накладка окремо, порожні колонки вихідних,
// тексти — в analysisLabels, унікальні ключі перетинів.
const a1 = lesson({ id: "l1", disciplineId: "d-А", groupIds: ["g-А1"] });
const b1 = lesson({ id: "l2", disciplineId: "d-Б", groupIds: ["g-Б1"] });
const ctx = (coverage: "FULL" | "PARTIAL"): CalendarContext => ({
  disciplines: [discipline("d-А", "Дисципліна А"), discipline("d-Б", "Дисципліна Б")],
  groups: [group("g-А1", "d-А", "А1", ["l1"]), group("g-Б1", "d-Б", "Б1", ["l2"])],
  unresolvedRecords: [],
  effectiveWeekCount: 14,
  groupAnalysis: [
    { groupId: "g-А1", disciplineId: "d-А", compatibility: "FEASIBLE" },
    { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "FEASIBLE" },
  ] as never,
  labelCtx: { mode: "GLOBAL", coverage },
});
const source = (overlaps: CalendarSource["overlaps"] = []): CalendarSource => ({
  kind: "ANALYSIS",
  lessons: [a1, b1],
  overlaps,
  overlapOverviewComplete: true,
});

describe("межі висновку допустимої групи в сітці", () => {
  it("підпис без застережень за FULL і з «лише для перевіреної частини» за PARTIAL", () => {
    expect(feasibleLabel("FULL")).toBe("Допустима група");
    expect(feasibleLabel(null)).toBe("Допустима група");
    expect(feasibleLabel("PARTIAL")).toContain("лише для перевіреної частини");
  });

  it("aria-label події з тоном ok додає межі за PARTIAL", () => {
    expect(eventAriaLabel(source(), ctx("FULL"), a1)).toContain("допустима група");
    expect(eventAriaLabel(source(), ctx("FULL"), a1)).not.toContain("лише для перевіреної частини");
    expect(eventAriaLabel(source(), ctx("PARTIAL"), a1)).toContain("допустима група, лише для перевіреної частини");
  });
});

describe("внутрішня накладка групи відрізняється від перетину варіантів", () => {
  const internal = source([overlap(["l1", "l2"], "INTERNAL_GROUP")]);
  const cross = source([overlap(["l1", "l2"], "CROSS_DISCIPLINE")]);

  it("INTERNAL_GROUP має власний тон і підпис, CROSS_DISCIPLINE — «перетин варіантів»", () => {
    expect(lessonTone(internal, ctx("FULL"), a1)).toBe("internal");
    expect(lessonTone(cross, ctx("FULL"), a1)).toBe("warn");
    expect(eventAriaLabel(internal, ctx("FULL"), a1)).toContain("внутрішня накладка групи");
    expect(eventAriaLabel(internal, ctx("FULL"), a1)).not.toContain("перетин варіантів");
    expect(eventAriaLabel(cross, ctx("FULL"), a1)).toContain("перетин варіантів");
  });

  it("ALTERNATIVE_GROUPS лишається нейтральним", () => {
    const alt = source([overlap(["l1", "l2"], "ALTERNATIVE_GROUPS")]);
    expect(["ok", "plain"]).toContain(lessonTone(alt, ctx("FULL"), a1));
  });
});

describe("visibleDays: порожніх колонок вихідних немає", () => {
  const sat = lesson({ id: "s", disciplineId: "d-А", groupIds: ["g-А1"], day: 6, weeks: [1, 2] });
  const satBad = lesson({ id: "sb", disciplineId: "d-А", groupIds: ["g-А1"], day: 6, weeks: [30] });
  it("субота з придатним заняттям показується", () => {
    expect(visibleDays([sat], 14)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("заняття суботи, що йде в «Не вдалося розмістити», колонку не додає", () => {
    expect(visibleDays([satBad], 14)).toEqual([1, 2, 3, 4, 5]);
  });
  it("без weekCount поведінка не змінилась", () => {
    expect(visibleDays([satBad])).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("тексти й ключі", () => {
  it("повідомлення про непридатні тижні — в analysisLabels, нейтральне, без «Перевірте дані»", () => {
    const text = PLACEABLE_UNUSABLE_TEXT(14);
    expect(text).toContain("1–14");
    expect(text).toContain("у календарі не показується");
    expect(text).not.toMatch(/Перевірте дані/);
  });

  it("ключ перетину відрізняє кілька перетинів тієї самої пари", () => {
    const x = overlap(["l1", "l2"], "CROSS_DISCIPLINE", { weeks: [1] });
    const y = overlap(["l1", "l2"], "CROSS_DISCIPLINE", { weeks: [2] });
    const z = overlap(["l1", "l2"], "INTERNAL_GROUP", { weeks: [1] });
    expect(new Set([overlapKey(x), overlapKey(y), overlapKey(z)]).size).toBe(3);
  });
});
