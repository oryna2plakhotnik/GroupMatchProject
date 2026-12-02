import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Stepper, { STEPS } from "./Stepper";

// PR2: індикатор має чотири етапи. «Збереження звіту» більше не етап: звіт завантажується кнопкою на «Оцінка»
// (`AGENTS.md` §1). «Крок N з 4» — лічильник етапів інтерфейсу, а не нумерація User Journey.

const render = (current: number) => renderToStaticMarkup(<Stepper current={current} />);

describe("Stepper: чотири етапи", () => {
  it("підписи етапів — без «Збереження звіту»", () => {
    expect([...STEPS]).toEqual(["Додавання даних", "Перевірка даних", "Аналіз", "Оцінка"]);
  });

  it("на desktop показано всі чотири підписи й жодного згадування збереження звіту", () => {
    const html = render(2);
    for (const label of ["Додавання даних", "Перевірка даних", "Аналіз", "Оцінка"]) expect(html).toContain(label);
    expect(html).not.toContain("Збереження звіту");
  });

  it("лічильник на mobile — «Крок N з 4», а не «з 5»", () => {
    const html = render(2);
    expect(html).toContain('aria-label="Крок 2 з 4: Перевірка даних"');
    expect(html).toMatch(/Крок\s*(<!-- -->)?2(<!-- -->)?\s*з\s*(<!-- -->)?4/);
    expect(html).not.toMatch(/з\s*(<!-- -->)?5/);
  });

  it("mobile-смуг стільки, скільки етапів: чотири", () => {
    expect(render(1).match(/<i /g)).toHaveLength(4);
  });

  it("останній етап «Оцінка» — поточний; попередні позначено пройденими", () => {
    const html = render(4);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html.match(/\(пройдено\)/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Крок 4 з 4: Оцінка"');
  });

  it("поточний етап рівно один і лише на першому кроці немає пройдених", () => {
    const html = render(1);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).not.toContain("(пройдено)");
  });
});
