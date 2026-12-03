import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StartPage from "./StartPage";

// Рев'ю #208, п. 2: індикатор має чотири етапи, тож бейдж на `/` не може казати «5 кроків».
beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const html = () =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <StartPage />
      </MemoryRouter>
    </QueryClientProvider>,
  ).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("StartPage: бейдж кроків", () => {
  it("«4 кроки · від ІНП до звіту», а не «5 кроків»", () => {
    const text = html();
    expect(text).toContain("4 кроки · від ІНП до звіту");
    expect(text).not.toContain("5 кроків");
  });
});
