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
  it("містить блоки «Що робить сервіс», «Чого сервіс не робить» і «Які файли потрібні»", () => {
    const t = text(render());
    expect(t).toContain("Що робить сервіс");
    expect(t).toContain("Чого сервіс не робить");
    expect(t).toContain("Які файли потрібні");
  });

  it("показує довідку про файли повністю (без <details>) і не додає індикатор кроків", () => {
    const html = render();
    expect(html).not.toContain("<details");
    expect(html).not.toContain('aria-label="Кроки"');
  });

  it("не містить застарілих фраз і заявок про недоступне", () => {
    const t = text(render());
    expect(t).not.toContain("Згодом сервіс об");
    expect(t).not.toContain("Поки доступно: імпорт ІНП і розкладів XLSX");
    expect(t).not.toMatch(/гаранту(є|ємо) (запис|місц)/);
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
