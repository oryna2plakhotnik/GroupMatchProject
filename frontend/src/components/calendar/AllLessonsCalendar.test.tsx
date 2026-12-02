import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatibleCatalog } from "../../dev/fixtures/analysis";
import { lesson } from "../../dev/fixtures/analysis/builders";
import type { CalendarSource } from "../../lib/analysisView";
import type { CalendarContext } from "../../lib/calendarView";
import AllLessonsCalendar from "./AllLessonsCalendar";

const context = (effectiveWeekCount: number): CalendarContext => ({
  disciplines: compatibleCatalog.disciplines,
  groups: compatibleCatalog.groups,
  unresolvedRecords: [],
  effectiveWeekCount,
  groupAnalysis: null,
  labelCtx: null,
});
const source: CalendarSource = {
  kind: "INPUT",
  lessons: [lesson({ id: "x", disciplineId: "d-А", groupIds: ["g-А1"], weeks: [1, 2, 3] })],
  overlaps: null,
  overlapOverviewComplete: null,
};

const render = (week: number | undefined, weekCount: number) =>
  renderToStaticMarkup(<AllLessonsCalendar source={source} context={context(weekCount)} focusedGroupIds={[]} week={week} />);

describe("AllLessonsCalendar: тиждень, заданий ззовні, стискається до меж семестру (рев'ю PR #201 №12)", () => {
  it("тиждень понад кількість тижнів показується як останній, а «наступний» неактивний", () => {
    const html = render(99, 3);
    expect(html).toContain("Тиждень 3 з 3");
    expect(html).toMatch(/aria-label="Наступний тиждень"[^>]*disabled/);
  });

  it("тиждень менший за 1 показується як перший, а «попередній» неактивний", () => {
    const html = render(0, 3);
    expect(html).toContain("Тиждень 1 з 3");
    expect(html).toMatch(/aria-label="Попередній тиждень"[^>]*disabled/);
  });

  it("коректний зовнішній тиждень не змінюється; без нього календар починає з першого", () => {
    expect(render(2, 3)).toContain("Тиждень 2 з 3");
    expect(render(undefined, 3)).toContain("Тиждень 1 з 3");
  });
});
