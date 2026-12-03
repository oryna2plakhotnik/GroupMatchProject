import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, noSolution, partial, timedOut } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultView from "./ResultView";

// Рядок «з якою групою перетин» (червоний) у картці дисципліни не має злипатися з рядком заняття над ним:
// список перетинів отримує верхній відступ понад проміжок сітки (mt-1). Лише клас, без піксельних перевірок.

const noop = () => {};
const html = (analysis: AnalysisDTO) =>
  renderToStaticMarkup(<ResultView analysis={analysis} onRerun={noop} onCheckState={noop} busy={false} />);

const CONFLICT_LISTS = /<ul class="([^"]*text-err-fg[^"]*)">/g;

describe("DisciplineResultCard: відступ над рядком перетину", () => {
  it("кожен список «перетин з…» має верхній відступ mt-1 і лишається на всю ширину сітки", () => {
    const found = [compatible, noSolution, partial, timedOut].flatMap((a) =>
      [...html(a).matchAll(CONFLICT_LISTS)].map((m) => m[1]),
    );
    expect(found.length, "у фікстурах є хоча б один список перетинів").toBeGreaterThan(0);
    for (const classes of found) {
      expect(classes).toContain("col-span-full");
      expect(classes).toContain("mt-1");
    }
  });
});
