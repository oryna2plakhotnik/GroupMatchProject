import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, failedInterrupted, noSolution, running, timedOut } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultView from "./ResultView";

// Слот календаря на сторінці результату (epics/05 §6.3–§6.4): секція не залежить від наявності `details`,
// заглушки «ще не підключений» немає.

const noop = () => {};
const view = (analysis: AnalysisDTO, calendar?: ReactNode) =>
  renderToStaticMarkup(<ResultView analysis={analysis} onRerun={noop} onCheckState={noop} busy={false} calendar={calendar} />);

const MARK = <p data-testid="calendar-slot">КАЛЕНДАР</p>;

describe("ResultView: слот календаря", () => {
  it.each([
    ["COMPLETED · сумісний вибір", compatible],
    ["COMPLETED · немає рішення", noSolution],
    ["TIMED_OUT (details = null)", timedOut],
    ["FAILED (details = null)", failedInterrupted],
    ["RUNNING (details = null)", running],
  ])("%s: календар показується", (_name, analysis) => {
    expect(view(analysis, MARK)).toContain("КАЛЕНДАР");
  });

  it("заглушки «ще не підключений» немає ні зі слотом, ні без нього", () => {
    for (const html of [view(compatible, MARK), view(compatible)]) {
      expect(html).not.toMatch(/ще не підключений|окремою\s+задачею \(5\.2\)/);
    }
  });

  it("застереження НП-9 є завжди: календар друкує його сам (ResultCalendar.test), а без слота воно лишається в ResultView", () => {
    const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    expect(text(view(compatible))).toContain("не є особистим планом");
  });

  it("розкладка за дизайном 5.0: календар зліва (першим у розмітці), перетини й категорії дисциплін — у правій колонці", () => {
    const html = view(noSolution, MARK);
    const slot = html.indexOf("КАЛЕНДАР");
    const aside = html.indexOf("<aside");
    expect(slot).toBeGreaterThan(-1);
    expect(aside).toBeGreaterThan(slot);
    expect(html.indexOf("Перетини занять")).toBeGreaterThan(aside);
    expect(html.indexOf("Категорії дисциплін")).toBeGreaterThan(aside);
    expect(html).toContain("lg:grid-cols-[minmax(0,1fr)_340px]");
  });

  it("без результату (TIMED_OUT) правої колонки немає: лише календар на всю ширину", () => {
    const html = view(timedOut, MARK);
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("lg:grid-cols-");
  });

  it("з результатом закріплені шапка «Оцінка сумісності груп» і календар (sticky), без внутрішньої прокрутки", () => {
    const html = view(noSolution, MARK);
    const beforeCalendar = html.slice(0, html.indexOf("КАЛЕНДАР"));
    expect(beforeCalendar.match(/lg:sticky/g)).toHaveLength(2);
    // Шапка стоїть першою закріпленою, календар — другою (під нею).
    expect(beforeCalendar.indexOf("lg:sticky")).toBeLessThan(beforeCalendar.indexOf("Оцінка сумісності груп"));
    expect(beforeCalendar.lastIndexOf("lg:sticky")).toBeGreaterThan(beforeCalendar.indexOf("Оцінка сумісності груп"));
    for (const forbidden of ["lg:max-h-", "lg:overflow-y-auto"]) expect(html).not.toContain(forbidden);
  });

  it("без результату (правої колонки немає) календар не закріплюється", () => {
    const html = view(timedOut, MARK);
    expect(html).not.toContain("lg:sticky");
    expect(html).not.toContain("lg:max-h-");
  });
});
