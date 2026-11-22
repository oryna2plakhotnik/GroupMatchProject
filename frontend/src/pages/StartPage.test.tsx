import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StartPage from "./StartPage";

// Рендер у рядок (середовище node, без jsdom): початковий стан сторінки старту без збереженої сесії.
// Семестр вибирається тим самим полем, що й «День» у формі заняття (`ui/Dropdown.tsx`), а не нативним select.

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
  it("є випадаючим полем (комбобокс) з підписом «Семестр» і значенням «Осінній» за замовчуванням", () => {
    const html = render();
    expect(html).toContain('for="semester"');
    expect(html).toMatch(/<button[^>]*id="semester"[^>]*role="combobox"/);
    expect(html).toContain("Осінній");
  });

  it("не є нативним select і не показує інших семестрів, поки список закритий", () => {
    const html = render();
    expect(html).not.toContain("<select");
    expect(html).not.toContain('role="listbox"');
    expect(html).not.toContain("Весняний");
    expect(html).not.toContain("Літній");
  });
});
