import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DATA_PREP } from "../lib/serviceScope";
import DataPrepGuide from "./DataPrepGuide";

// US-01: довідка «Які файли потрібні» — згортуваний <details>, закритий за замовчуванням (лише на `/add`).
const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

describe("DataPrepGuide", () => {
  it("згортуваний <details> із заголовком «Які файли потрібні», закритий за замовчуванням", () => {
    const html = renderToStaticMarkup(<DataPrepGuide />);
    expect(html).toContain("<details");
    expect(html).toContain("<summary");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(strip(html)).toContain("Які файли потрібні");
  });

  it("містить усі пункти з serviceScope", () => {
    const text = strip(renderToStaticMarkup(<DataPrepGuide />));
    for (const line of [...DATA_PREP.items, ...DATA_PREP.structure, ...DATA_PREP.unsupported, ...DATA_PREP.rules])
      expect(text).toContain(line.replace(/\s+/g, " "));
  });

  it("не містить запитів до API: у розмітці немає форм і посилань на сервер", () => {
    const html = renderToStaticMarkup(<DataPrepGuide />);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("/api/");
  });
});
