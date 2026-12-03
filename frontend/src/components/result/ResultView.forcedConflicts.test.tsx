import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, forcedConflicts, forcedConflictsPartial, noSolution, partial, timedOut } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultSummaryBar from "./ResultSummaryBar";
import ResultView from "./ResultView";

// Пари блоку «неминучий за будь-якої групи» на /result (мітка «Накладка неминуча для дисципліни»): пари позначено в «Перетини занять», окремого блоку немає, у шапці
// «Неминучі» — «щонайменше N» (неминучі пари + дисципліни блоку; рішення Т1/Т2). Повний виклад — лише в HTML-звіті.

const noop = () => {};
const page = (a: AnalysisDTO) => renderToStaticMarkup(<ResultView analysis={a} onRerun={noop} onCheckState={noop} busy={false} />);
const bar = (a: AnalysisDTO) => renderToStaticMarkup(<ResultSummaryBar analysis={a} />);
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const count = (t: string, s: string) => t.split(s).length - 1;

describe("сторінка: пари з блоку позначено в «Перетини занять»", () => {
  it("мітка «Накладка неминуча для дисципліни» на трьох парах; окремого блоку (заголовка) немає", () => {
    for (const a of [forcedConflicts, forcedConflictsPartial]) {
      const html = page(a);
      expect(count(html, "Накладка неминуча для дисципліни</span>")).toBe(3);
      expect(html).not.toMatch(/<h[23][^>]*>\s*(Накладка неминуча для дисципліни|Неминучий за будь-якої групи)/);
      expect(text(html)).not.toContain("перетин із:");
    }
  });

  it("мітки стоять у переліку перетинів, до «Категорії дисциплін»", () => {
    const aside = page(forcedConflicts).split("<aside")[1];
    expect(aside.indexOf("Перетини занять")).toBeLessThan(aside.indexOf("Накладка неминуча для дисципліни"));
    expect(aside.indexOf("Накладка неминуча для дисципліни")).toBeLessThan(aside.indexOf("Категорії дисциплін"));
  });

  it("без блоку в даних міток немає", () => {
    for (const a of [compatible, noSolution, partial, timedOut]) expect(text(page(a))).not.toContain("неминуча для дисципліни");
  });

  it("на сторінці немає пояснення блоку", () => {
    expect(text(page(forcedConflicts))).not.toContain("можна лише обрати, з ким перетинатися");
    expect(text(page(forcedConflictsPartial))).not.toContain("Лише для перевіреної частини: неперевірені групи");
  });
});

describe("шапка: «Неминучі» враховує дисципліни блоку", () => {
  it("окремої мітки «За будь-якої групи» в шапці немає", () => {
    for (const a of [forcedConflicts, forcedConflictsPartial]) expect(text(bar(a))).not.toContain("За будь-якої групи");
  });

  it("лічильник без `title`: пояснення складу N не залежить від наведення (touch, скрінрідери)", () => {
    for (const a of [forcedConflicts, forcedConflictsPartial]) expect(bar(a)).not.toContain("title=");
  });

  it("FULL: неминучі пари + по одній на дисципліну блоку — «щонайменше 2» (1 пара + дисципліна Р)", () => {
    const t = text(bar(forcedConflicts));
    expect(t).toContain("Неминучі: щонайменше 2");
    expect(t).not.toContain("перевіреній частині");
  });

  it("PARTIAL: неминучість лише в перевіреній частині (пара `true` / VERIFIED_SUBSET, #210 + дисципліна блоку): «щонайменше 2»", () => {
    const t = text(bar(forcedConflictsPartial));
    expect(t).toContain("Неминучі в перевіреній частині: щонайменше 2");
    expect(t).toContain("Часткове покриття");
  });

  it("«Не встановлено» не рахує пари блоку (вони підписані в переліку); «Перетинів немає» немає", () => {
    const full = text(bar(forcedConflicts));
    expect(full).not.toContain("Не встановлено");
    expect(full).not.toContain("Перетинів немає");
    // PARTIAL: пара Я1 ↔ лекція В — `true` / VERIFIED_SUBSET (обидві дисципліни без неперевірених груп, #210): як за FULL.
    const partial = text(bar(forcedConflictsPartial));
    expect(partial).not.toContain("Не встановлено");
    expect(partial).not.toContain("Перетинів немає");
  });

  it("без блоку «Неминучі» як було: без «щонайменше»", () => {
    const t = text(bar(noSolution));
    expect(t).toMatch(/Неминучі: \d/);
    expect(t).not.toContain("щонайменше");
    expect(t).toContain("Не встановлено:");
  });
});
