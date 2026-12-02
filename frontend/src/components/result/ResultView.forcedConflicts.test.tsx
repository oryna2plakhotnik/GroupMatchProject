import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, forcedConflicts, forcedConflictsPartial, noSolution, partial } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultSummaryBar from "./ResultSummaryBar";
import ResultView from "./ResultView";

// «Неминучий за будь-якої групи» на /result: блок у правій колонці й лічильник у шапці (рішення Т1, 2026-12-02).

const noop = () => {};
const page = (a: AnalysisDTO) => renderToStaticMarkup(<ResultView analysis={a} onRerun={noop} onCheckState={noop} busy={false} />);
const bar = (a: AnalysisDTO) => renderToStaticMarkup(<ResultSummaryBar analysis={a} />);
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("шапка: лічильник «За будь-якої групи»", () => {
  it("рахує дисципліни блоку й стоїть у рядку «Накладки:» після «Неминучі»", () => {
    const t = text(bar(forcedConflicts));
    expect(t).toContain("За будь-якої групи: 1");
    expect(t.indexOf("За будь-якої групи")).toBeGreaterThan(t.indexOf("Накладки:"));
    expect(t.indexOf("За будь-якої групи")).toBeGreaterThan(t.indexOf("Неминучі:"));
  });

  it("мітка тону err з іконкою (стан не лише кольором)", () => {
    expect(bar(forcedConflicts)).toMatch(/bg-err-bg[^"]*"[^>]*>(<svg.*?<\/svg>)?За будь-якої групи: 1/);
  });

  it("без блоку лічильника немає", () => {
    for (const a of [compatible, noSolution, partial]) expect(text(bar(a))).not.toContain("За будь-якої групи");
  });

  it("за PARTIAL лічильник теж є, покриття видно в шапці", () => {
    const t = text(bar(forcedConflictsPartial));
    expect(t).toContain("За будь-якої групи: 1");
    expect(t).toContain("Часткове покриття");
  });

  it("наявні мітки пар не змінюються: «Неминучі: 1» — пара Я1 ↔ лекція В, а не блок", () => {
    const t = text(bar(forcedConflicts));
    expect(t).toContain("Неминучі: 1");
    expect(t).toContain("Не встановлено: 3");
  });
});

describe("сторінка: блок у правій колонці", () => {
  it("блок є після «Перетини занять» і до «Категорії дисциплін»", () => {
    const aside = page(forcedConflicts).split("<aside")[1];
    const at = (s: string) => aside.indexOf(s);
    expect(at("Перетини занять")).toBeGreaterThan(-1);
    expect(at("Неминучий за будь-якої групи")).toBeGreaterThan(at("Перетини занять"));
    expect(at("Категорії дисциплін")).toBeGreaterThan(at("Неминучий за будь-якої групи"));
  });

  it("за порожнього переліку блоку немає", () => {
    for (const a of [compatible, noSolution, partial]) expect(text(page(a))).not.toContain("Неминучий за будь-якої групи");
  });

  it("на сторінці немає пояснення блоку", () => {
    expect(text(page(forcedConflicts))).not.toContain("можна лише обрати, з ким перетинатися");
    expect(text(page(forcedConflictsPartial))).not.toContain("Лише для перевіреної частини: неперевірені групи");
  });
});
