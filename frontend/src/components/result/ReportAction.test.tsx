import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ReportAction from "./ReportAction";

// Кнопка звіту статична: повідомлення про завантаження винесено окремо (ReportNotice), тож після завантаження
// блок не змінюється й кнопка не стрибає. Кнопка кольорова (primary), з іконкою завантаження, по правому краю.

const base = { disabled: false, saving: false, blockedMessage: null, onDownload: () => {} };
const render = (over: Partial<Parameters<typeof ReportAction>[0]> = {}) =>
  renderToStaticMarkup(<ReportAction {...base} {...over} />);
// Атрибут кнопки, а не слово в класах (`disabled:cursor-not-allowed`).
const isDisabled = (html: string) => /<button[^>]*\sdisabled(=""|\s|>)/.test(html);
const wrapperClass = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? "";

describe("ReportAction", () => {
  it("кнопка «Завантажити HTML-звіт» з іконкою завантаження, доступна", () => {
    const html = render();
    expect(html).toContain("Завантажити HTML-звіт");
    expect(html).toMatch(/<button[^>]*>\s*<svg/);
    expect(isDisabled(html)).toBe(false);
  });

  it("кнопка кольорова (primary)", () => {
    expect(render()).toContain("bg-primary");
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

  it("не показує повідомлень про результат (вони винесені в ReportNotice)", () => {
    expect(render()).not.toContain("Звіт завантажено");
  });

  it("кнопка вирівняна по правому краю блоку сталої ширини", () => {
    const cls = wrapperClass(render());
    expect(cls).toContain("flex-col");
    expect(cls).toContain("items-end");
    expect(cls).toContain("sm:w-72");
  });

  it("блок однаковий у всіх станах (кнопка не стрибає)", () => {
    expect(wrapperClass(render({ saving: true }))).toBe(wrapperClass(render()));
    expect(wrapperClass(render({ disabled: true, blockedMessage: "причина" }))).toBe(wrapperClass(render()));
  });
});
