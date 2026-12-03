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
  it("показує календар «Календар занять» з перемикачем тижня й текстом, що це не особистий план", () => {
    const t = text(view(inputFor(compatibleCatalog), compatible));
    expect(t).toContain("Календар занять");
    expect(t).not.toContain("Усі заняття");
    expect(t).toContain("Тиждень 1 з 14");
    expect(t).toContain("не є особистим планом");
  });

  it("усі групи каталогу видимі, позначки допустимості й перетинів — з результату", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    for (const d of compatibleCatalog.disciplines) expect(html).toContain(d.name);
    expect(html).toContain("без перетину");
    expect(html).not.toContain("допустима група");
    expect(html).toContain("є перетин варіантів");
  });

  it("«N тиждень · M занять» — біля заголовка; окремого рядка «Тиждень N: … занять, год–год» немає", () => {
    const t = text(view(inputFor(compatibleCatalog), compatible));
    expect(t).toMatch(/Календар занять 1 тиждень · \d+ (заняття|занять) ‹ Тиждень/);
    expect(t).not.toMatch(/Тиждень \d+: \d+ занять/);
  });

  it("легенда: «Без перетину» замість «Допустима група»", () => {
    const t = text(view(inputFor(compatibleCatalog), compatible));
    expect(t).toContain("Без перетину");
    expect(t).not.toContain("Допустима група");
  });

  it("легенда показує лише наявні стани: є «Без перетину» і «Перетин варіантів», немає «Внутрішня накладка групи» і «Не перевірено»", () => {
    const t = text(view(inputFor(compatibleCatalog), compatible));
    expect(t).toContain("Без перетину");
    expect(t).toContain("Перетин варіантів");
    expect(t).not.toContain("Внутрішня накладка групи");
    expect(t).not.toContain("Не перевірено");
  });

  it("на картці події немає часу (він у лівій осі), а повний час лишається в aria-label", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    const cards = [...html.matchAll(/<button[^>]*aria-label="[^"]*"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]*>/g, ""));
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).not.toMatch(/\d{2}:\d{2}/);
    expect(html).toMatch(/aria-label="[^"]*\d{2}:\d{2}–\d{2}:\d{2}/);
  });

  it("лекція підписана просто «лекція», без «спільна лекція: групи …»", () => {
    const t = text(view(inputFor(compatibleCatalog), compatible));
    expect(t).toContain("лекція");
    expect(t).not.toMatch(/спільна лекція: групи|лекція: група/);
  });

  it("підсвічення: заняття групи позначені, решта ні; банера з кнопкою «Зняти підсвічування» немає", () => {
    const focus = { key: "l-А1", disciplineId: "d-А", groupIds: ["g-А1"] };
    const html = renderToStaticMarkup(
      <ResultCalendar input={inputFor(compatibleCatalog)} analysis={compatible} revision={INPUT_REVISION} focus={focus} onFocusChange={noop} />,
    );
    const expected = compatibleCatalog.lessons.filter((l) => l.groupIds.includes("g-А1") && l.weeks?.includes(1)).length;
    expect(expected).toBeGreaterThan(0);
    // Кожне заняття є і в сітці (широкий екран), і в переліку за днями (вузький): позначки по дві на заняття.
    expect(html.match(/data-focused="true"/g) ?? []).toHaveLength(expected * 2);
    expect(html).not.toContain("Зняти підсвічування");
    expect(html).not.toContain("Підсвічено групу");
  });

  it("кожне заняття календаря має позначку, за якою клік по ньому не вважається кліком деінде", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    expect(html).toContain("data-focus-target");
  });

  it("тиждень можна задати ззовні (перекидання при виборі дисципліни справа)", () => {
    const html = renderToStaticMarkup(
      <ResultCalendar input={inputFor(compatibleCatalog)} analysis={compatible} revision={INPUT_REVISION} week={7} />,
    );
    expect(text(html)).toContain("Тиждень 7 з");
  });

  it("без підсвічення жодне заняття не позначене", () => {
    expect(view(inputFor(compatibleCatalog), compatible)).not.toContain("data-focused");
  });

  it("зеленої галочки на заняттях немає", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    expect(html).not.toContain("text-ok-fg");
  });

  it("заняття без перетину нейтрального кольору: зелених класів немає ні на подіях, ні в легенді; стан лишається в aria-label", () => {
    const html = view(inputFor(compatibleCatalog), compatible);
    expect(html).toContain(", без перетину");
    expect(html).toContain("Без перетину");
    expect(html).not.toMatch(/border-ok-bd|border-l-ok-fg|bg-ok-bg/);
  });

  it("без рішення: той самий календар усіх занять, перетини позначені, жодного режиму «приклад плану»", () => {
    const html = view(inputFor(noSolutionCatalog), noSolution);
    expect(html).toContain("є перетин варіантів");
    expect(html).not.toMatch(/Приклад плану|Сумісна комбінація|Діагностичний приклад/);
    for (const d of noSolutionCatalog.disciplines) expect(html).toContain(d.name);
  });

  it("часткові дані: календар показує заняття без перетину; неповні заняття — окремо, не в сітці", () => {
    const html = view(inputFor(partialCatalog, "PARTIAL"), partial);
    expect(html).toContain("без перетину");
    expect(html).not.toContain("допустима група");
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
    expect(html).not.toContain("без перетину");
    expect(html).not.toContain("є перетин варіантів");
    expect(html).not.toContain("внутрішня накладка групи");
    expect(text(html)).toContain("не є особистим планом");
  });

  it.each([
    ["TIMED_OUT", timedOut],
    ["RUNNING", running],
  ])("%s: позначок немає, тож і легенди станів немає", (_name, analysis) => {
    const t = text(view(inputFor(compatibleCatalog), analysis));
    for (const label of ["Без перетину", "Перетин варіантів", "Внутрішня накладка групи", "Не перевірено"]) {
      expect(t).not.toContain(label);
    }
  });

  it("не доведене («plain») відрізняється від «без перетину» (ok): лише контур без заливки, без зелених класів", () => {
    const plain = view(inputFor(compatibleCatalog), timedOut);
    expect(plain).toContain("border-line bg-transparent");
    expect(plain).not.toMatch(/border-line bg-soft|border-ok-bd|bg-ok-bg/);
    const ok = view(inputFor(compatibleCatalog), compatible);
    expect(ok).toContain("border-line bg-soft");
    expect(ok).not.toContain("border-line bg-transparent");
  });

  it("результат для іншої редакції входу не показує своїх позначок і каталогу", () => {
    const html = view(inputFor(noSolutionCatalog), compatible, INPUT_REVISION + 1);
    expect(html).not.toContain("без перетину");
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
