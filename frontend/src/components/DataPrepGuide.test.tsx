import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DATA_PREP } from "../lib/serviceScope";
import DataPrepGuide from "./DataPrepGuide";

// US-01: перелік на `/` (повністю) і на `/add` (згортуваний <details>) має однаковий вміст.
const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

describe("DataPrepGuide", () => {
  it("на старті показується повністю, без <details>", () => {
    const html = renderToStaticMarkup(<DataPrepGuide />);
    expect(html).not.toContain("<details");
    expect(strip(html)).toContain("Які файли потрібні");
  });

  it("на кроці додавання — згортуваний <details> із заголовком «Які файли потрібні», закритий за замовчуванням", () => {
    const html = renderToStaticMarkup(<DataPrepGuide collapsible />);
    expect(html).toContain("<details");
    expect(html).toContain("<summary");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(strip(html)).toContain("Які файли потрібні");
  });

  it("вміст в обох варіантах однаковий і містить усі пункти з serviceScope", () => {
    const full = strip(renderToStaticMarkup(<DataPrepGuide />));
    const folded = strip(renderToStaticMarkup(<DataPrepGuide collapsible />));
    for (const line of [...DATA_PREP.items, ...DATA_PREP.structure, ...DATA_PREP.unsupported, ...DATA_PREP.rules]) {
      const needle = line.replace(/\s+/g, " ");
      expect(full).toContain(needle);
      expect(folded).toContain(needle);
    }
  });

  it("не містить запитів до API: у розмітці немає форм і посилань на сервер", () => {
    const html = renderToStaticMarkup(<DataPrepGuide collapsible />);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("/api/");
  });
});
