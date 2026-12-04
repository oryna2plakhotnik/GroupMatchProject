import { describe, expect, it } from "vitest";
import addPage from "./AddDataPage.tsx?raw";

// WCAG 2.4.11 (фокус не перекритий): коли кнопка в довгому списку файлів отримує фокус з клавіатури, браузер не повинен
// залишати її під закріпленою панеллю переходу. Vitest віддає порожній рядок для `.css`, тож index.css читаємо напряму.
const fsModule = "node:fs";
const fs = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(p: URL, enc: string): string };
const css = fs.readFileSync(new URL("../index.css", import.meta.url), "utf-8");

describe("sticky-панель переходу не перекриває сфокусований елемент", () => {
  it("панель позначена класом gm-sticky-bar", () => {
    expect(addPage).toMatch(/sticky bottom-0[^"]*gm-sticky-bar|gm-sticky-bar[^"]*sticky bottom-0/);
  });

  it("лише поки панель є на сторінці, документ резервує місце під нею для прокручування до фокуса", () => {
    expect(css).toMatch(/html:has\(\.gm-sticky-bar\)\s*\{[^}]*scroll-padding-bottom:\s*[\d.]+rem/);
  });
});
