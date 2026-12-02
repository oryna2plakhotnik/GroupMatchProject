import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, compatibleCatalog, inputFor, INPUT_REVISION, noSolution, partial, partialCatalog, running, timedOut } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import { toCalendarSource } from "../../lib/analysisView";
import { buildCalendarContext } from "../../lib/calendarView";
import AllLessonsCalendar from "../calendar/AllLessonsCalendar";
import ResultCalendar from "./ResultCalendar";
import ResultUnplaced from "./ResultUnplaced";
import ResultView from "./ResultView";

// Права колонка /result: перетини → «Не вдалося розмістити» → категорії дисциплін. Кнопка звіту — у шапці «Оцінка сумісності груп».

const noop = () => {};
const CAL = <p>КАЛЕНДАР</p>;
const ACTIONS = <p>ДІЇ-ЗВІТ</p>;
const UNPLACED = <p>НЕРОЗМІЩЕНІ</p>;

const view = (analysis: AnalysisDTO, slots: { calendar?: ReactNode; actions?: ReactNode; unplaced?: ReactNode } = {}) =>
  renderToStaticMarkup(<ResultView analysis={analysis} onRerun={noop} onCheckState={noop} busy={false} {...slots} />);

describe("ResultView: порядок правої колонки", () => {
  it("з результатом: у <aside> перетини, нерозміщені, категорії дисциплін — саме в такому порядку; кнопка звіту — не тут", () => {
    const html = view(noSolution, { calendar: CAL, actions: ACTIONS, unplaced: UNPLACED });
    const at = (s: string) => html.indexOf(s);
    const aside = html.slice(at("<aside"));
    expect(at("<aside")).toBeGreaterThan(at("КАЛЕНДАР"));
    expect(aside).not.toContain("ДІЇ-ЗВІТ");
    expect(aside.indexOf("Перетини занять")).toBeLessThan(aside.indexOf("НЕРОЗМІЩЕНІ"));
    expect(aside.indexOf("НЕРОЗМІЩЕНІ")).toBeLessThan(aside.indexOf("Категорії дисциплін"));
  });

  it("кнопка звіту стоїть у шапці «Оцінка сумісності груп»: після заголовка й до календаря та правої колонки", () => {
    const html = view(compatible, { calendar: CAL, actions: ACTIONS, unplaced: UNPLACED });
    const at = (s: string) => html.indexOf(s);
    expect(at("ДІЇ-ЗВІТ")).toBeGreaterThan(at("Оцінка сумісності груп"));
    expect(at("ДІЇ-ЗВІТ")).toBeLessThan(at("КАЛЕНДАР"));
    expect(at("ДІЇ-ЗВІТ")).toBeLessThan(at("<aside"));
    expect(html.match(/ДІЇ-ЗВІТ/g)).toHaveLength(1);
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

  it("ResultCalendar не містить секції нерозміщених; ResultUnplaced показує її, коли нерозміщені є", () => {
    const withUnplaced = { input: inputFor(partialCatalog, "PARTIAL"), analysis: partial, revision: INPUT_REVISION };
    expect(renderToStaticMarkup(<ResultCalendar {...withUnplaced} />)).not.toContain("Не вдалося розмістити в календарі");
    expect(renderToStaticMarkup(<ResultUnplaced {...withUnplaced} />)).toContain("Не вдалося розмістити в календарі");
  });

  it("коли нерозміщених немає (0), блоку «Не вдалося розмістити» на /result немає зовсім", () => {
    expect(renderToStaticMarkup(<ResultUnplaced {...props} />)).toBe("");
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
