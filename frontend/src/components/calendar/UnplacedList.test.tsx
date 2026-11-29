import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatibleCatalog } from "../../dev/fixtures/analysis";
import { lesson } from "../../dev/fixtures/analysis/builders";
import type { CalendarContext } from "../../lib/calendarView";
import UnplacedList from "./UnplacedList";

const ctx: CalendarContext = {
  disciplines: compatibleCatalog.disciplines,
  groups: compatibleCatalog.groups,
  unresolvedRecords: [],
  effectiveWeekCount: 14,
  groupAnalysis: null,
  labelCtx: null,
};

const render = (weeks: number[] | null) =>
  renderToStaticMarkup(
    <UnplacedList
      lessons={[lesson({ id: "x", disciplineId: "d-А", groupIds: ["g-А1"], weeks })]}
      records={[]}
      ctx={ctx}
      weekCount={14}
    />,
  );

describe("UnplacedList: PLACEABLE-заняття з непридатними тижнями не губиться", () => {
  it.each([
    ["weeks = null", null],
    ["порожні тижні", []],
    ["тижні поза діапазоном", [15, 30]],
  ])("%s — показується з дисципліною, групою й причиною", (_name, weeks) => {
    const html = render(weeks);
    expect(html).toContain("Дисципліна А");
    expect(html).toContain("А1");
    expect(html).toContain("тижні");
    expect(html).toContain("у календарі не показується");
  });

  it("коректне заняття не потрапляє в секцію, а лічильник дорівнює нулю", () => {
    const html = render([1, 2]);
    expect(html).not.toContain("Дисципліна А");
    expect(html).toContain("Усі заняття мають підтверджені день, час і тижні.");
  });
});
