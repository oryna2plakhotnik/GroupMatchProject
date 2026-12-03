import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ReportAction from "./ReportAction";

// Рев'ю #208 (ручна перевірка): після завантаження повідомлення розширювало блок дій, він переносився під чипи й кнопка
// «стрибала» ліворуч. Блок має сталу ширину на sm+, тож повідомлення переноситься всередині, а кнопка не рухається.

const base = { disabled: false, saving: false, blockedMessage: null, note: null, onDownload: () => {} };
const render = (over: Partial<Parameters<typeof ReportAction>[0]> = {}) =>
  renderToStaticMarkup(<ReportAction {...base} {...over} />);
const note = { tone: "ok" as const, text: "Звіт збережено. Файл відкривається без інтернету й без входу в сервіс." };

describe("ReportAction", () => {
  it("кнопка «Завантажити звіт» без повідомлень", () => {
    const html = render();
    expect(html).toContain("Завантажити звіт");
    expect(html).not.toContain("Звіт збережено");
    expect(html).not.toContain("disabled");
  });

  it("під час формування — «Формуємо звіт…» і неактивна кнопка", () => {
    const html = render({ saving: true });
    expect(html).toContain("Формуємо звіт…");
    expect(html).toContain("disabled");
  });

  it("експорт недоступний — неактивна кнопка й причина", () => {
    const html = render({ disabled: true, blockedMessage: "Дані змінено — запустіть аналіз ще раз" });
    expect(html).toContain("disabled");
    expect(html).toContain("Дані змінено — запустіть аналіз ще раз");
  });

  it("показує повідомлення про результат", () => {
    expect(render({ note })).toContain("Звіт збережено.");
  });

  it("блок має однакову сталу ширину з повідомленням і без нього (кнопка не стрибає)", () => {
    const width = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? "";
    expect(width(render())).toContain("sm:w-72");
    expect(width(render({ note }))).toBe(width(render()));
    expect(width(render({ disabled: true, blockedMessage: "причина" }))).toBe(width(render()));
  });
});
