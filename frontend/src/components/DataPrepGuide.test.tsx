import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DATA_PREP } from "../lib/serviceScope";
import DataPrepGuide from "./DataPrepGuide";

// US-01: довідка на `/add` — згортуваний <details>, закритий за замовчуванням, зі стислим вмістом.
const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

const render = () => renderToStaticMarkup(<DataPrepGuide />);

describe("DataPrepGuide", () => {
  it("згортуваний <details> із заголовком «Які файли потрібні», закритий за замовчуванням", () => {
    const html = render();
    expect(html).toContain("<details");
    expect(html).toContain("<summary");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(strip(html)).toContain("Які файли потрібні");
  });

  it("містить усі пункти з serviceScope", () => {
    const text = strip(render());
    for (const line of [...DATA_PREP.items, ...DATA_PREP.structure, ...DATA_PREP.unsupported, ...DATA_PREP.rules])
      expect(text).toContain(line.replace(/\s+/g, " "));
  });

  it("коротка довідка: чотири змістові блоки, непідтримуване — мітками з іконкою, текст не розростається", () => {
    const html = render();
    for (const title of ["Потрібно", "Структура", "Не підтримується", "Правила"]) expect(strip(html)).toContain(title);
    for (const item of DATA_PREP.unsupported) {
      const escaped = item.replace(/[()]/g, "\\$&");
      expect(html).toMatch(new RegExp(`bg-err-bg[^>]*>(<svg.*?</svg>)?${escaped}`));
    }
    expect(strip(html).length).toBeLessThan(800);
  });

  it("не містить запитів до API: у розмітці немає форм і посилань на сервер", () => {
    const html = render();
    expect(html).not.toContain("<form");
    expect(html).not.toContain("/api/");
  });
});
