import { describe, expect, it } from "vitest";
import addPage from "./AddDataPage.tsx?raw";
import checkPage from "./CheckPage.tsx?raw";
import resultPage from "./ResultPage.tsx?raw";

// Stepper стоїть в одному й тому самому місці на всіх сторінках. Приховані елементи (sr-only) перед ним у контейнері
// з `space-y-*` додавали б йому верхній відступ (margin діє й на абсолютно позиціоновані sr-only), тому
// заголовок h1 стоїть ПІСЛЯ Stepper. Остаточне розташування — ручна перевірка в браузері.

const at = (src: string, needle: string) => {
  const i = src.indexOf(needle);
  expect(i, `немає «${needle}»`).toBeGreaterThanOrEqual(0);
  return i;
};

describe("Stepper: однакове розташування", () => {
  it("/check (очікування аналізу): перед Stepper немає sr-only елементів", () => {
    const waiting = checkPage.slice(at(checkPage, "Виконуємо аналіз") - 80);
    expect(at(waiting, "<Stepper")).toBeLessThan(at(waiting, 'className="sr-only"'));
  });

  it("/result: перед Stepper немає sr-only елементів", () => {
    expect(at(resultPage, "<Stepper")).toBeLessThan(at(resultPage, 'className="sr-only"'));
  });

  it("/add і /check (перевірка даних): Stepper — перший у контейнері, без sr-only перед ним", () => {
    for (const src of [addPage, checkPage]) {
      const i = at(src, "<Stepper current={");
      expect(src.slice(Math.max(0, i - 160), i)).not.toContain("sr-only");
    }
  });

  it("h1 лишається на сторінках аналізу й результату (структура заголовків не втрачена)", () => {
    expect(checkPage).toContain("Виконуємо аналіз</h1>");
    expect(resultPage).toContain("Результат аналізу</h1>");
  });
});
