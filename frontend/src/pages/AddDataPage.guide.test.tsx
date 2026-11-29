import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// US-01: перелік доступний повторно на `/add` як згортуваний блок, без нових кроків індикатора й маршрутів.
// AddDataPage залежить від сесії й запитів, тому перевіряємо підключення в коді, а розмітку — у DataPrepGuide.test.tsx.
const addPage = readFileSync(new URL("./AddDataPage.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

describe("AddDataPage: довідка «Які файли потрібні»", () => {
  it("підключає той самий DataPrepGuide у згортуваному вигляді", () => {
    expect(addPage).toMatch(/import DataPrepGuide from "..\/components\/DataPrepGuide"/);
    expect(addPage).toMatch(/<DataPrepGuide\s+collapsible/);
  });

  it("не додає маршрутів для вступу", () => {
    expect(app).not.toMatch(/path="\/(intro|about|guide)"/);
  });
});
