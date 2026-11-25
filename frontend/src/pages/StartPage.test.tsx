import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StartPage from "./StartPage";

// Рендер у рядок (середовище node, без jsdom): початковий стан сторінки старту без збереженої сесії.
// Семестр вибирається сегментованим перемикачем (радіогрупа з трьох семестрів), як у макеті Figma; раніше було
// випадне поле того самого вигляду, що й «День» у формі заняття (`ui/Dropdown.tsx`). Рішення про заміну — 25.11.2026.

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

describe("StartPage: поле «Семестр»", () => {
  it("є радіогрупою з підписом «Семестр», а за замовчуванням вибрано «Осінній»", () => {
    const html = render();
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-labelledby="semester-label"');
    expect(html).toContain('id="semester-label"');
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(3);
    const checked = radios.filter((r) => r.includes("checked"));
    expect(checked).toHaveLength(1);
    expect(checked[0]).toContain('value="AUTUMN"');
  });

  it("не є нативним select чи випадним списком і одразу показує всі три семестри", () => {
    const html = render();
    expect(html).not.toContain("<select");
    expect(html).not.toContain('role="combobox"');
    expect(html).not.toContain('role="listbox"');
    expect(html).toContain("Осінній");
    expect(html).toContain("Весняний");
    expect(html).toContain("Літній");
  });
});
