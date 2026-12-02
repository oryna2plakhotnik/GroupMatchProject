import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, forcedConflicts, forcedConflictsPartial, noSolution, partial } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultSummaryBar from "./ResultSummaryBar";
import ResultView from "./ResultView";

// «Неминучий за будь-якої групи» на /result: пари позначено в «Перетини занять», окремого блоку й мітки в шапці
// немає (рішення Т1/Т2 після огляду PR); повний виклад — лише в HTML-звіті.

const noop = () => {};
const page = (a: AnalysisDTO) => renderToStaticMarkup(<ResultView analysis={a} onRerun={noop} onCheckState={noop} busy={false} />);
const bar = (a: AnalysisDTO) => renderToStaticMarkup(<ResultSummaryBar analysis={a} />);
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const count = (t: string, s: string) => t.split(s).length - 1;

describe("сторінка: пари з блоку позначено в «Перетини занять»", () => {
  it("мітка «За будь-якої групи» на трьох парах; окремого блоку «Неминучий за будь-якої групи» немає", () => {
    for (const a of [forcedConflicts, forcedConflictsPartial]) {
      const t = text(page(a));
      expect(count(t, "За будь-якої групи")).toBe(3);
      expect(t).not.toContain("Неминучий за будь-якої групи");
      expect(t).not.toContain("перетин із:");
    }
  });

  it("мітки стоять у переліку перетинів, до «Категорії дисциплін»", () => {
    const aside = page(forcedConflicts).split("<aside")[1];
    expect(aside.indexOf("Перетини занять")).toBeLessThan(aside.indexOf("За будь-якої групи"));
    expect(aside.indexOf("За будь-якої групи")).toBeLessThan(aside.indexOf("Категорії дисциплін"));
  });

  it("без блоку в даних міток немає", () => {
    for (const a of [compatible, noSolution, partial]) expect(text(page(a))).not.toContain("За будь-якої групи");
  });

  it("на сторінці немає пояснення блоку", () => {
    expect(text(page(forcedConflicts))).not.toContain("можна лише обрати, з ким перетинатися");
    expect(text(page(forcedConflictsPartial))).not.toContain("Лише для перевіреної частини: неперевірені групи");
  });
});

describe("шапка: без окремого лічильника, але в згоді з переліком", () => {
  it("мітки «За будь-якої групи» в шапці немає", () => {
    for (const a of [forcedConflicts, forcedConflictsPartial]) expect(text(bar(a))).not.toContain("За будь-якої групи");
  });

  it("«Не встановлено» не рахує пари, підписані в переліку як «За будь-якої групи»", () => {
    const t = text(bar(forcedConflicts));
    expect(t).toContain("Неминучі: 1");
    expect(t).not.toContain("Не встановлено");
    expect(t).not.toContain("Перетинів немає");
  });

  it("наявні мітки без блоку не змінюються", () => {
    expect(text(bar(noSolution))).toContain("Не встановлено:");
  });
});
