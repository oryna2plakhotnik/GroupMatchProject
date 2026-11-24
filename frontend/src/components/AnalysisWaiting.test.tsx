import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AnalysisWaiting from "./AnalysisWaiting";

// Рендер у рядок (середовище node, без jsdom). Заглушка не має вдавати працюючий аналіз (AGENTS.md §8):
// жодних відсотків, лічильника часу, прогрес-бару чи виконаних пунктів.

const html = renderToStaticMarkup(<AnalysisWaiting />);

describe("AnalysisWaiting: екран очікування-заглушка", () => {
  it("є областю стану з підписом про майбутні дії", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Що відбуватиметься після підключення");
  });

  it("не містить лічильника часу й обіцянок тривалості", () => {
    expect(html).not.toContain("Минуло");
    expect(html).not.toContain("кілька секунд");
    expect(html).not.toContain("15 секунд");
  });

  it("не показує відсотків і не має елемента progressbar", () => {
    // Лише видимий текст: клас ширини відрізка смуги (w-[38%]) не є показаним прогресом.
    const text = html.replace(/<[^>]*>/g, " ");
    expect(text).not.toMatch(/\d\s*%/);
    expect(html).not.toContain('role="progressbar"');
  });
});
