import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Modal from "./Modal";

// Рендер у рядок (середовище node): розмітка й атрибути доступності модального вікна форми. Фокус, Esc, клік по фону
// й повернення фокуса на відкривача статичним рендером не перевіряються: це ручний чекліст PR.

const render = (props: Partial<Parameters<typeof Modal>[0]> = {}) =>
  renderToStaticMarkup(
    <Modal open title="Додати заняття" subtitle="Методи оптимізації" onRequestClose={() => {}} {...props}>
      <p>Вміст форми</p>
    </Modal>,
  );

describe("Modal", () => {
  it("діалог із доступною назвою — заголовок", () => {
    const html = render();
    const labelledby = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(labelledby).toBeTruthy();
    expect(html).toMatch(new RegExp(`<h2[^>]*id="${labelledby}"[^>]*>Додати заняття</h2>`));
  });

  it("підзаголовок називає контекст (дисципліну)", () => {
    expect(render()).toContain("Методи оптимізації");
  });

  it("відкрите: вміст показано", () => {
    expect(render()).toContain("Вміст форми");
  });

  it("закрите: вмісту форми немає в розмітці, а отже, немає прихованих полів і чернеток", () => {
    expect(render({ open: false })).not.toContain("Вміст форми");
  });

  it("кнопка закриття має доступну назву й не є нативно disabled", () => {
    const html = render();
    expect(html).toContain('aria-label="Закрити"');
    expect(html).not.toContain('disabled=""');
  });

  it("поки триває збереження, закриття недоступне (aria-disabled), але кнопка лишається в фокусі", () => {
    const html = render({ closeBusy: true });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it("без closeBusy атрибута aria-disabled немає", () => {
    expect(render()).not.toContain('aria-disabled="');
  });
});
