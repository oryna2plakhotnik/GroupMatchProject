import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StartPage from "./StartPage";

// Вступ на `/` (US-00, US-01; епік 6 §6.1) і кнопка демо-даних (7.3): розмітка до створення сесії, без запитів до API.
beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function render(): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <StartPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ");

describe("StartPage: вступ", () => {
  it("містить блоки «Що робить сервіс» і «Чого сервіс не робить»", () => {
    const t = text(render());
    expect(t).toContain("Що робить сервіс");
    expect(t).toContain("Чого сервіс не робить");
  });

  it("не містить довідки «Які файли потрібні»", () => {
    const t = text(render());
    expect(t).not.toContain("Які файли потрібні");
    expect(t).not.toContain("Не підтримується");
  });

  it("не містить технічної перевірки зв’язку UI → API → БД (навіть у dev-режимі)", () => {
    const t = text(render());
    expect(t).not.toContain("Перевірка зв’язку");
    expect(t).not.toContain("Перевірити знову");
  });

  it("не додає індикатор кроків", () => {
    expect(render()).not.toContain('aria-label="Кроки"');
  });

  it("не містить застарілих фраз і заявок про недоступне", () => {
    const t = text(render());
    expect(t).not.toContain("Згодом сервіс об");
    expect(t).not.toContain("Поки доступно: імпорт ІНП і розкладів XLSX");
    expect(t).not.toMatch(/гаранту(є|ємо) (запис|місц)/);
  });

  it("не містить блоку «Що залишається за вами»", () => {
    const t = text(render());
    expect(t).not.toContain("Що залишається за вами");
    expect(t).not.toContain("Самостійно записуєтесь у САЗ");
  });

  it("не містить рядка «Поки доступно… Найближчим часом…» і довгих пояснень", () => {
    const t = text(render());
    expect(t).not.toContain("Поки доступно");
    expect(t).not.toContain("Найближчим часом");
    expect(t).not.toContain("перевіряється лише сумісність занять");
  });

  it("містить кнопку «Спробувати на демо-даних» і форму «Почати роботу»", () => {
    const t = text(render());
    expect(t).toContain("Спробувати на демо-даних");
    expect(t).toContain("Почати роботу");
  });

  it("пояснює, що демо-дані знеособлені й не є вашими", () => {
    expect(text(render())).toMatch(/демо-дані|демонстраційн/i);
  });
});
