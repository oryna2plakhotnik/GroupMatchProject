import { describe, expect, it } from "vitest";
import { lesson, overlap } from "../dev/fixtures/analysis/builders";
import type { CalendarSource } from "./analysisView";
import { eventAriaLabel, lessonTone, overlapsForLesson, type CalendarContext } from "./calendarView";

const ctx: CalendarContext = {
  disciplines: [],
  groups: [],
  unresolvedRecords: [],
  effectiveWeekCount: 14,
  groupAnalysis: null,
  labelCtx: null,
};

// Однаковий час 10:00–11:20 у понеділок для a і b; тижні занять різні.
const a = lesson({ id: "a", disciplineId: "d1", groupIds: ["g1"], weeks: [1, 2, 3] });
const b = lesson({ id: "b", disciplineId: "d2", groupIds: ["g2"], weeks: [3, 4] });
const c = lesson({ id: "c", disciplineId: "d3", groupIds: ["g3"], weeks: [5, 6] });

const source = (overlaps: CalendarSource["overlaps"]): CalendarSource => ({
  kind: "ANALYSIS",
  lessons: [a, b, c],
  overlaps,
  overlapOverviewComplete: true,
});

describe("перетини враховують і час, і тиждень", () => {
  // Backend віддає перетин лише для спільних тижнів (a ∩ b = {3}); a і c мають той самий час, але без спільного тижня.
  const s = source([overlap(["a", "b"], "CROSS_DISCIPLINE", { weeks: [3] })]);

  it("спільний тиждень — перетин позначено", () => {
    expect(overlapsForLesson(s, "a", 3)).toHaveLength(1);
    expect(lessonTone(s, ctx, a, 3)).toBe("warn");
    expect(eventAriaLabel(s, ctx, b, 3)).toContain("є перетин варіантів");
  });

  it("однаковий час, але тиждень не спільний — без позначки", () => {
    expect(overlapsForLesson(s, "a", 1)).toEqual([]);
    expect(lessonTone(s, ctx, a, 1)).not.toBe("warn");
    // «без перетину» теж містить «перетин», тож перевіряємо саме позначку перетину.
    expect(eventAriaLabel(s, ctx, b, 4)).not.toContain("є перетин варіантів");
  });

  it("заняття без пари в calendarOverlaps (однаковий час, різні тижні) — без позначки в усі тижні", () => {
    for (let w = 1; w <= 14; w += 1) expect(lessonTone(s, ctx, c, w)).not.toBe("warn");
  });

  it("без номера тижня повертаються всі перетини заняття (для картки)", () => {
    expect(overlapsForLesson(s, "a")).toHaveLength(1);
  });

  it("ALTERNATIVE_GROUPS у спільний тиждень не фарбується як перетин варіантів", () => {
    const alt = source([overlap(["a", "b"], "ALTERNATIVE_GROUPS", { weeks: [3] })]);
    expect(lessonTone(alt, ctx, a, 3)).not.toBe("warn");
  });

  it("джерело без позначок (INPUT) — перетинів немає в жодному тижні", () => {
    const none: CalendarSource = { kind: "INPUT", lessons: [a, b], overlaps: null, overlapOverviewComplete: null };
    expect(overlapsForLesson(none, "a", 3)).toEqual([]);
  });
});
