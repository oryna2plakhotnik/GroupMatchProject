import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Stepper from "./Stepper";

// UX /add: глобальний індикатор без рамки, зі з'єднувальними лініями; єдина максимальна ширина 1104 px на всіх кроках.
// Наявну поведінку (чотири етапи, aria-current, «Крок N з 4») перевіряє Stepper.test.tsx.

const render = (current: number) => renderToStaticMarkup(<Stepper current={current} />);

describe("Stepper: вигляд", () => {
  it("має власну максимальну ширину 1104 px", () => {
    expect(render(2)).toContain("max-w-[1104px]");
  });

  it("desktop-блок без зовнішньої рамки й фону картки", () => {
    const nav = /<nav[^>]*>/.exec(render(2))?.[0] ?? "";
    expect(nav).toBeTruthy();
    expect(nav).not.toMatch(/\bborder\b|bg-card|rounded-card/);
  });

  it("між чотирма кроками три з'єднувальні лінії, приховані від допоміжних технологій", () => {
    const html = render(2);
    expect(html.match(/data-step-connector/g)).toHaveLength(3);
    for (const m of html.matchAll(/<li[^>]*data-step-connector[^>]*>/g)) expect(m[0]).toContain('aria-hidden="true"');
  });

  it("лінії позначають пройдений відрізок: на кроці 3 пройдено дві лінії", () => {
    expect(render(3).match(/data-step-connector="done"/g)).toHaveLength(2);
    expect(render(1).match(/data-step-connector="done"/g)).toBeNull();
  });

  it("з'єднувальні лінії не ламають доступність: aria-current і «(пройдено)» як раніше", () => {
    const html = render(3);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html.match(/\(пройдено\)/g)).toHaveLength(2);
  });
});
