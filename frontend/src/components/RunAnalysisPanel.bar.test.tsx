import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RunAnalysisPanel from "./RunAnalysisPanel";

// Запуск аналізу в нижній панелі: лише кнопка (підписи й підказки — у самій панелі), а помилки запуску лишаються видимими.

const base = { planListConfirmed: true, scope: "VERIFIED_SUBSET" as const, busy: false, error: null, onRun: () => {} };
const render = (over: Partial<Parameters<typeof RunAnalysisPanel>[0]> = {}) =>
  renderToStaticMarkup(<RunAnalysisPanel {...base} variant="bar" {...over} />);

describe("RunAnalysisPanel variant=bar", () => {
  it("підпис кнопки можна задати: «Запустити частковий аналіз»", () => {
    expect(render({ label: "Запустити частковий аналіз" })).toContain("Запустити частковий аналіз");
  });

  it("без label лишається «Запустити аналіз»", () => {
    expect(render()).toContain("Запустити аналіз");
  });

  it("власних підказок немає: їх показує нижня панель", () => {
    const html = render({ planListConfirmed: false });
    expect(html).not.toContain("Підтвердьте перелік дисциплін");
    expect(html).not.toContain("часткове покриття");
  });

  it("перелік не підтверджено — кнопка нативно неактивна", () => {
    const html = render({ planListConfirmed: false });
    expect((html.match(/<button[^>]*>/)?.[0] ?? "")).toContain("disabled");
  });

  it("помилка запуску показується, а OFFER_PARTIAL пропонує частковий аналіз", () => {
    const html = render({ error: { action: "OFFER_PARTIAL", message: "Дані неповні." } });
    expect(html).toContain("Дані неповні.");
    expect(html).toContain("Запустити частковий аналіз");
  });

  it("під час запиту кнопка неактивна", () => {
    expect((render({ busy: true }).match(/<button[^>]*>/)?.[0] ?? "")).toContain("disabled");
  });
});
