import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  compatible,
  compatibleCatalog,
  failedInterrupted,
  inputFor,
  INPUT_REVISION,
  noSolution,
  noSolutionCatalog,
  partial,
  partialCatalog,
  running,
  timedOut,
} from "../../dev/fixtures/analysis";
import type { AnalysisDTO, InputDTO } from "../../api";
import ResultCalendar from "./ResultCalendar";

// Календар на /result: джерело й позначки — за epics/05 §6.3 і overview.md §5.1; календар не є особистим планом (НП-9).

const noop = () => {};
const view = (input: InputDTO, analysis: AnalysisDTO, revision = INPUT_REVISION) =>
  renderToStaticMarkup(<ResultCalendar input={input} analysis={analysis} revision={revision} onWeekChange={noop} />);
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ResultCalendar: чинний COMPLETED", () => {
  it("показує календар «Усі заняття» з перемикачем тижня й текстом, що це не особистий план", () => {
    const t = text(view(inputFor(compatibleCatalog), compatible));
    expect(t).toContain("Усі заняття");
    expect(t).toContain("Тиждень 1 з 14");
    expect(t).toContain("не є особистим планом");
  });

  it("усі групи каталогу видимі, позначки допустимості й перетинів — з результату", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    for (const d of compatibleCatalog.disciplines) expect(html).toContain(d.name);
    expect(html).toContain("допустима група");
    expect(html).toContain("є перетин варіантів");
  });

  it("без рішення: той самий календар усіх занять, перетини позначені, жодного режиму «приклад плану»", () => {
    const html = view(inputFor(noSolutionCatalog), noSolution);
    expect(html).toContain("є перетин варіантів");
    expect(html).not.toMatch(/Приклад плану|Сумісна комбінація|Діагностичний приклад/);
    for (const d of noSolutionCatalog.disciplines) expect(html).toContain(d.name);
  });

  it("часткові дані: допустима група з межею «лише для перевіреної частини»", () => {
    const html = view(inputFor(partialCatalog, "PARTIAL"), partial);
    expect(html).toContain("лише для перевіреної частини");
  });
});

describe("ResultCalendar: джерело — InputDTO без позначок", () => {
  it.each([
    ["TIMED_OUT", timedOut],
    ["FAILED", failedInterrupted],
    ["RUNNING", running],
  ])("%s: заняття з входу, без позначок допустимості й перетинів", (_name, analysis) => {
    const html = view(inputFor(compatibleCatalog), analysis);
    for (const d of compatibleCatalog.disciplines) expect(html).toContain(d.name);
    expect(html).not.toContain("допустима група");
    expect(html).not.toContain("є перетин варіантів");
    expect(html).not.toContain("внутрішня накладка групи");
    expect(text(html)).toContain("не є особистим планом");
  });

  it("результат для іншої редакції входу не показує своїх позначок і каталогу", () => {
    const html = view(inputFor(noSolutionCatalog), compatible, INPUT_REVISION + 1);
    expect(html).not.toContain("допустима група");
    expect(html).not.toContain("є перетин варіантів");
    for (const d of noSolutionCatalog.disciplines) expect(html).toContain(d.name);
    expect(html).not.toContain(compatibleCatalog.disciplines.find((d) => !noSolutionCatalog.disciplines.some((n) => n.id === d.id))!.name);
  });
});

describe("ResultCalendar: без мокових рядків", () => {
  it("жодних позначок демонстраційних даних у розмітці", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    expect(html).not.toMatch(/МОК для розробки|Демонстраційні дані|ще не підключений/);
  });
});
