import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible } from "../../dev/fixtures/analysis";
import DisciplineResultCard from "./DisciplineResultCard";

const d = compatible.details!;
const analysis = d.disciplineAnalysis[0];
const html = (highlighted: boolean) =>
  renderToStaticMarkup(
    <DisciplineResultCard
      analysis={analysis}
      groups={d.groupCategories.filter((g) => g.disciplineId === analysis.disciplineId)}
      catalog={d.catalog}
      overlaps={d.calendarOverlaps}
      overviewComplete={d.overlapOverviewComplete}
      highlighted={highlighted}
      onToggleHighlight={() => {}}
    />,
  );

describe("DisciplineResultCard: доступність підсвічення (рев'ю PR #201 №10)", () => {
  it("картка не є role=\"button\" із вкладеними кнопками: клавіатурна ціль — окрема кнопка з назвою дисципліни", () => {
    const out = html(false);
    expect(out).not.toContain('role="button"');
    expect(out).toMatch(/<h3[^>]*><button[^>]*aria-pressed="false"/);
  });

  it("стан підсвічення передає aria-pressed кнопки, а не <article>", () => {
    const out = html(true);
    expect(out).toMatch(/<h3[^>]*><button[^>]*aria-pressed="true"/);
    expect(out.match(/<article[^>]*>/)![0]).not.toContain("aria-pressed");
  });
});
