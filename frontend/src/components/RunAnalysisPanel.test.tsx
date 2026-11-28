import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RunAnalysisPanel from "./RunAnalysisPanel";

// Кнопка «Запустити аналіз» на /check (epics/05 §6.1): неактивна лише за planListConfirmed = false.

const base = { planListConfirmed: true, scope: "FULL" as const, busy: false, error: null, onRun: () => {} };
const render = (over: Partial<Parameters<typeof RunAnalysisPanel>[0]> = {}) =>
  renderToStaticMarkup(<RunAnalysisPanel {...base} {...over} />);
const button = (html: string) => (html.match(/<button[^>]*>/)?.[0] ?? "").replace(/class="[^"]*"/, "");

describe("RunAnalysisPanel", () => {
  it("активна кнопка «Запустити аналіз», коли перелік підтверджено", () => {
    const html = render();
    expect(html).toContain("Запустити аналіз");
    expect(button(html)).not.toContain("disabled");
    expect(html).not.toContain("Заглушка");
  });

  it("неактивна з підказкою підтвердити перелік, коли planListConfirmed = false", () => {
    const html = render({ planListConfirmed: false });
    expect(button(html)).toContain("disabled");
    expect(html).toContain("Підтвердьте перелік дисциплін");
  });

  it("за VERIFIED_SUBSET пояснює часткове покриття, за FULL — ні", () => {
    expect(render({ scope: "VERIFIED_SUBSET" })).toContain("часткове покриття");
    expect(render({ scope: "FULL" })).not.toContain("часткове покриття");
  });

  it("під час запиту кнопка неактивна", () => {
    expect(button(render({ busy: true }))).toContain("disabled");
  });

  it("помилка показується повідомленням; OFFER_PARTIAL пропонує частковий аналіз", () => {
    const html = render({ error: { action: "OFFER_PARTIAL", message: "Дані неповні." } });
    expect(html).toContain("Дані неповні.");
    expect(html).toContain("Запустити частковий аналіз");
  });

  it("CHECK_STATE дає кнопку «Перевірити стан»", () => {
    expect(render({ error: { action: "CHECK_STATE", message: "Аналіз уже виконується" } })).toContain("Перевірити стан");
  });
});
