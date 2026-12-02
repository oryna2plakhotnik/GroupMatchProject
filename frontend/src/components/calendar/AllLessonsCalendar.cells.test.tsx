import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatibleCatalog } from "../../dev/fixtures/analysis";
import { lesson } from "../../dev/fixtures/analysis/builders";
import type { CalendarSource } from "../../lib/analysisView";
import type { CalendarContext } from "../../lib/calendarView";
import AllLessonsCalendar from "./AllLessonsCalendar";

// Рев'ю PR #201 №15: рамка клітинки залежить від `emptySlots`, а події «накладаються» на її край від'ємними відступами.
const context: CalendarContext = {
  disciplines: compatibleCatalog.disciplines,
  groups: compatibleCatalog.groups,
  unresolvedRecords: [],
  effectiveWeekCount: 14,
  groupAnalysis: null,
  labelCtx: null,
};
const render = (lessons: ReturnType<typeof lesson>[]) => {
  const source: CalendarSource = { kind: "INPUT", lessons, overlaps: null, overlapOverviewComplete: null };
  return renderToStaticMarkup(<AllLessonsCalendar source={source} context={context} focusedGroupIds={[]} week={1} />);
};
const cells = (html: string) => html.match(/<div class="flex min-h-\[58px\][^"]*">/g) ?? [];

describe("клітинки сітки календаря: пунктирна рамка лише там, де є порожнє місце", () => {
  const two = [
    lesson({ id: "x1", disciplineId: "d-А", groupIds: ["g-А1"], day: 1, startTime: "10:00", endTime: "11:20" }),
    lesson({ id: "x2", disciplineId: "d-Б", groupIds: ["g-Б1"], day: 1, startTime: "10:00", endTime: "11:20" }),
    lesson({ id: "x3", disciplineId: "d-А", groupIds: ["g-А1"], day: 2, startTime: "10:00", endTime: "11:20" }),
  ];

  it("клітинка, заповнена найповніше, — з прозорою рамкою; решта в рядку — з пунктирною", () => {
    const c = cells(render(two));
    expect(c).toHaveLength(5); // пн–пт
    expect(c.filter((x) => x.includes("border-transparent"))).toHaveLength(1);
    expect(c.filter((x) => x.includes("border-dashed"))).toHaveLength(4);
  });

  it("події лягають на рамку клітинки від'ємними відступами (щоб рамка ховалась за ними)", () => {
    expect(cells(render(two))[0]).toContain("[&amp;&gt;button]:-mx-px");
  });

  it("рівна кількість подій у всіх днях — пунктиру немає ніде в тижні, де є заняття", () => {
    const one = ["1", "2", "3", "4", "5"].map((d) => lesson({ id: `d${d}`, disciplineId: "d-А", groupIds: ["g-А1"], day: Number(d) as 1, startTime: "10:00", endTime: "11:20" }));
    expect(cells(render(one)).every((x) => x.includes("border-transparent"))).toBe(true);
  });
});
