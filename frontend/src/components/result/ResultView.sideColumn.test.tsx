import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, compatibleCatalog, inputFor, INPUT_REVISION, noSolution, running, timedOut } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import { toCalendarSource } from "../../lib/analysisView";
import { buildCalendarContext } from "../../lib/calendarView";
import AllLessonsCalendar from "../calendar/AllLessonsCalendar";
import ResultCalendar from "./ResultCalendar";
import ResultUnplaced from "./ResultUnplaced";
import ResultView from "./ResultView";

// Права колонка /result за дизайном 5.0 (#87): кнопка звіту → перетини → «Не вдалося розмістити» → категорії дисциплін.

const noop = () => {};
const CAL = <p>КАЛЕНДАР</p>;
const ACTIONS = <p>ДІЇ-ЗВІТ</p>;
const UNPLACED = <p>НЕРОЗМІЩЕНІ</p>;

const view = (analysis: AnalysisDTO, slots: { calendar?: ReactNode; actions?: ReactNode; unplaced?: ReactNode } = {}) =>
  renderToStaticMarkup(<ResultView analysis={analysis} onRerun={noop} onCheckState={noop} busy={false} {...slots} />);

describe("ResultView: порядок правої колонки", () => {
  it("з результатом: дії, перетини, нерозміщені, категорії дисциплін — усе в <aside> і саме в такому порядку", () => {
    const html = view(noSolution, { calendar: CAL, actions: ACTIONS, unplaced: UNPLACED });
    const at = (s: string) => html.indexOf(s);
    expect(at("<aside")).toBeGreaterThan(at("КАЛЕНДАР"));
    expect(at("ДІЇ-ЗВІТ")).toBeGreaterThan(at("<aside"));
    expect(at("Перетини занять")).toBeGreaterThan(at("ДІЇ-ЗВІТ"));
    expect(at("НЕРОЗМІЩЕНІ")).toBeGreaterThan(at("Перетини занять"));
    expect(at("Категорії дисциплін")).toBeGreaterThan(at("НЕРОЗМІЩЕНІ"));
  });

  it("кнопка звіту стоїть першою в правій колонці: перед нею в <aside> нічого немає", () => {
    const html = view(compatible, { calendar: CAL, actions: ACTIONS, unplaced: UNPLACED });
    const aside = html.slice(html.indexOf("<aside"));
    expect(aside.replace(/^<aside[^>]*>/, "").startsWith("<p>ДІЇ-ЗВІТ</p>")).toBe(true);
  });

  it.each([
    ["TIMED_OUT", timedOut],
    ["RUNNING", running],
  ])("%s (details = null): правої колонки немає, дії й нерозміщені — під календарем, а не зникають", (_n, analysis) => {
    const html = view(analysis, { calendar: CAL, actions: ACTIONS, unplaced: UNPLACED });
    expect(html).not.toContain("<aside");
    expect(html.indexOf("ДІЇ-ЗВІТ")).toBeGreaterThan(html.indexOf("КАЛЕНДАР"));
    expect(html.indexOf("НЕРОЗМІЩЕНІ")).toBeGreaterThan(html.indexOf("ДІЇ-ЗВІТ"));
  });

  it("без слотів нічого зайвого не з'являється", () => {
    const html = view(compatible, { calendar: CAL });
    expect(html).not.toContain("ДІЇ-ЗВІТ");
    expect(html).not.toContain("НЕРОЗМІЩЕНІ");
  });
});

describe("«Не вдалося розмістити»: окремо від календаря на /result", () => {
  const input = inputFor(compatibleCatalog);
  const props = { input, analysis: compatible, revision: INPUT_REVISION };

  it("ResultCalendar більше не містить секції нерозміщених, ResultUnplaced містить", () => {
    expect(renderToStaticMarkup(<ResultCalendar {...props} />)).not.toContain("Не вдалося розмістити в календарі");
    expect(renderToStaticMarkup(<ResultUnplaced {...props} />)).toContain("Не вдалося розмістити в календарі");
  });

  it("AllLessonsCalendar за замовчуванням лишає секцію (dev-сторінка), з showUnplaced={false} — прибирає", () => {
    const source = toCalendarSource(input, compatible, INPUT_REVISION);
    const context = buildCalendarContext(input, compatible, source);
    const render = (extra: { showUnplaced?: boolean }) =>
      renderToStaticMarkup(
        <AllLessonsCalendar source={source} context={context} focusedGroupId={null} onFocusGroup={noop} {...extra} />,
      );
    expect(render({})).toContain("Не вдалося розмістити в календарі");
    expect(render({ showUnplaced: false })).not.toContain("Не вдалося розмістити в календарі");
  });
});
