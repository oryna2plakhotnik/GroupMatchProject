import { describe, expect, it } from "vitest";
import { discipline, group, lesson, overlap } from "../dev/fixtures/analysis/builders";
import { PLACEABLE_UNUSABLE_TEXT } from "./analysisLabels";
import type { CalendarSource } from "./analysisView";
import { visibleDays } from "./calendarLayout";
import {
  eventAriaLabel,
  legendTones,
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

describe("колір заняття — стан самого заняття (перетин), а не допустимість його групи", () => {
  const notFeasible = (): CalendarContext => ({
    ...ctx("FULL"),
    groupAnalysis: [
      { groupId: "g-А1", disciplineId: "d-А", compatibility: "NOT_FEASIBLE" },
      { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "NOT_FEASIBLE" },
    ] as never,
  });

  it("заняття без перетину за повного огляду й без недопустимої групи — ok", () => {
    expect(lessonTone(source(), ctx("FULL"), a1)).toBe("ok");
  });

  it("рев'ю PR #201 №6: «без перетину» не фарбується зеленим для недопустимої групи та за локального аналізу П-1 (читалося б як «допустимо»)", () => {
    expect(lessonTone(source(), notFeasible(), a1)).toBe("plain");
    expect(lessonTone(source(), { ...ctx("FULL"), labelCtx: { mode: "LOCAL", coverage: "FULL" } }, a1)).toBe("plain");
  });

  it("без повного огляду перетинів або без аналізу «без перетину» не стверджується: plain", () => {
    expect(lessonTone({ ...source(), overlapOverviewComplete: false }, ctx("FULL"), a1)).toBe("plain");
    expect(lessonTone({ kind: "INPUT", lessons: [a1, b1], overlaps: null, overlapOverviewComplete: null }, ctx("FULL"), a1)).toBe("plain");
  });

  it("неповна група — neu, перетин — warn (пріоритет перетину незмінний)", () => {
    const unchecked = { ...ctx("FULL"), groups: ctx("FULL").groups.map((g) => (g.id === "g-А1" ? { ...g, status: "UNCHECKED_MISSING_DATA" as const } : g)) };
    expect(lessonTone(source(), unchecked, a1)).toBe("neu");
    expect(lessonTone(source([overlap(["l1", "l2"], "CROSS_DISCIPLINE")]), ctx("FULL"), a1)).toBe("warn");
  });

  it("aria-label: «без перетину» замість «допустима група»; межі «лише для перевіреної частини» більше не додаються", () => {
    for (const coverage of ["FULL", "PARTIAL"] as const) {
      const label = eventAriaLabel(source(), ctx(coverage), a1);
      expect(label).toContain("без перетину");
      expect(label).not.toContain("допустима група");
      expect(label).not.toContain("лише для перевіреної частини");
    }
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

describe("legendTones: легенда лише з наявних станів показаного тижня", () => {
  const unchecked = { ...ctx("FULL"), groups: ctx("FULL").groups.map((g) => (g.id === "g-Б1" ? { ...g, status: "UNCHECKED_MISSING_DATA" as const } : g)) };

  it("лише заняття без перетину — тільки «ok»", () => {
    expect(legendTones(source(), ctx("FULL"), [a1, b1], 1)).toEqual(["ok"]);
  });

  it("є перетин — «ok» не лишається, якщо без перетину занять немає, а warn додається", () => {
    expect(legendTones(source([overlap(["l1", "l2"], "CROSS_DISCIPLINE")]), ctx("FULL"), [a1, b1], 1)).toEqual(["warn"]);
    const c1 = lesson({ id: "l3", disciplineId: "d-А", groupIds: ["g-А1"], day: 3 });
    expect(legendTones(source([overlap(["l1", "l2"], "CROSS_DISCIPLINE")]), ctx("FULL"), [a1, b1, c1], 1)).toEqual(["ok", "warn"]);
  });

  it("порядок стабільний (ok, neu, warn, internal), «plain» у легенду не потрапляє", () => {
    const src = source([overlap(["l1", "l2"], "INTERNAL_GROUP")]);
    // Окреме заняття неповної групи Б1 (поза накладкою) дає «не перевірено»; a1 і b1 мають внутрішню накладку.
    const c1 = lesson({ id: "l9", disciplineId: "d-Б", groupIds: ["g-Б1"], day: 4 });
    expect(legendTones(src, unchecked, [a1, b1, c1], 1)).toEqual(["neu", "internal"]);
    const input: CalendarSource = { kind: "INPUT", lessons: [a1, b1], overlaps: null, overlapOverviewComplete: null };
    expect(legendTones(input, ctx("FULL"), [a1, b1], 1)).toEqual([]);
  });

  it("без занять тижня легенди немає", () => {
    expect(legendTones(source(), ctx("FULL"), [], 1)).toEqual([]);
  });
});
