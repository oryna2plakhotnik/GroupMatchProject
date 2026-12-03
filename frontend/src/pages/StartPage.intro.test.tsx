import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StartPage from "./StartPage";
import startPageSource from "./StartPage.tsx?raw";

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

  it("містить блок демо «Хочете спершу подивитися, як це працює?» із кнопкою «Протестувати демо» і форму «Почати роботу»", () => {
    const t = text(render());
    expect(t).toContain("Хочете спершу подивитися, як це працює?");
    expect(t).toContain("Відкрийте готовий приклад розкладу без завантаження власних файлів");
    expect(t).not.toContain("власних файлів.");
    expect(t).toContain("Протестувати демо");
    expect(t).toContain("Почати роботу");
  });

  it("старий блок демо («Спробувати без власних файлів», «Спробувати на демо-даних») прибрано", () => {
    const t = text(render());
    expect(t).not.toContain("Спробувати без власних файлів");
    expect(t).not.toContain("Спробувати на демо-даних");
  });

  it("плитка блоку демо з іконкою ракети", () => {
    expect(startPageSource).toContain('<Icon name="rocket"');
    expect(startPageSource).not.toContain('<Icon name="play"');
  });

  it("відступ від хедера задає Layout (mainPadding), а не від’ємні відступи сторінки", () => {
    expect(startPageSource).not.toContain("-mt-2.5");
    expect(startPageSource).not.toContain("md:-mt-1");
  });

  it("вибраний семестр без внутрішньої обводки, але жирнішим текстом (не лише фоном)", () => {
    const html = render();
    const labels = html.match(/<label[^>]*>(?:(?!<\/label>).)*<\/label>/gs) ?? [];
    const semesters = labels.filter((l) => l.includes('name="semester"'));
    expect(semesters).toHaveLength(3);
    const selected = semesters.filter((l) => l.includes("checked"));
    expect(selected).toHaveLength(1);
    expect(selected[0]).toContain("font-semibold");
    expect(selected[0]).toContain("border-transparent");
    for (const other of semesters.filter((l) => !l.includes("checked"))) expect(other).not.toContain("font-semibold");
  });

  it("кнопка демо — залита (tonal) зі стрілкою, а не друга головна кнопка «Почати роботу»", () => {
    const html = render();
    expect(html).toMatch(/bg-sel[^>]*>(<svg.*?<\/svg>)?\s*Протестувати демо\s*(<svg|<\/button>)/s);
  });
});
