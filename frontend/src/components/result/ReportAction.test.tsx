import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ReportAction from "./ReportAction";

// Рев'ю #208 (ручна перевірка): після завантаження повідомлення розширювало блок дій, він переносився під чипи й кнопка
// «стрибала» ліворуч. Блок має сталу ширину на sm+, тож повідомлення переноситься всередині, а кнопка не рухається.

const base = { disabled: false, saving: false, blockedMessage: null, note: null, onDownload: () => {} };
const render = (over: Partial<Parameters<typeof ReportAction>[0]> = {}) =>
  renderToStaticMarkup(<ReportAction {...base} {...over} />);
// Атрибут кнопки, а не слово в класах (`disabled:cursor-not-allowed`).
const isDisabled = (html: string) => /<button[^>]*\sdisabled(=""|\s|>)/.test(html);
const note = { tone: "ok" as const, text: "Звіт завантажено" };

describe("ReportAction", () => {
  it("кнопка «Завантажити HTML-звіт» без повідомлень", () => {
    const html = render();
    expect(html).toContain("Завантажити HTML-звіт");
    expect(html).not.toContain("Звіт завантажено");
    expect(isDisabled(html)).toBe(false);
  });

  it("під час формування — «Формуємо звіт…» і неактивна кнопка", () => {
    const html = render({ saving: true });
    expect(html).toContain("Формуємо звіт…");
    expect(isDisabled(html)).toBe(true);
  });

  it("експорт недоступний — неактивна кнопка й причина", () => {
    const html = render({ disabled: true, blockedMessage: "Дані змінено — запустіть аналіз ще раз" });
    expect(isDisabled(html)).toBe(true);
    expect(html).toContain("Дані змінено — запустіть аналіз ще раз");
  });

  it("показує повідомлення про результат", () => {
    expect(render({ note })).toContain("Звіт завантажено");
  });

  it("кнопка й повідомлення вирівняні по правому краю блоку", () => {
    const wrapper = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? "";
    expect(wrapper(render())).toMatch(/\bflex\b/);
    expect(wrapper(render())).toContain("flex-col");
    expect(wrapper(render())).toContain("items-end");
  });

  it("блок має однакову сталу ширину з повідомленням і без нього (кнопка не стрибає)", () => {
    const width = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? "";
    expect(width(render())).toContain("sm:w-72");
    expect(width(render({ note }))).toBe(width(render()));
    expect(width(render({ disabled: true, blockedMessage: "причина" }))).toBe(width(render()));
  });
});
