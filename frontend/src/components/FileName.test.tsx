import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FileName from "./FileName";

// Назва файлу в рядку: не обрізається (ревʼю PR #222, п.4: `title` недоступний з клавіатури й тачу), довга назва
// переноситься на кілька рядків, розширення не відривається від кінця й не стискається; title лишається для миші.

const NAME = "schedule_faculty_of_informatics_autumn_2025.xlsx";

describe("FileName", () => {
  const html = renderToStaticMarkup(<FileName name={NAME} />);

  it("повна назва — в атрибуті title", () => {
    expect(html).toContain(`title="${NAME}"`);
  });

  it("основна частина переноситься, розширення винесено в окремий елемент, що не стискається", () => {
    expect(html).toMatch(/<span[^>]*overflow-wrap:anywhere[^>]*>schedule_faculty_of_informatics_autumn_2025<\/span>/);
    expect(html).toMatch(/<span[^>]*shrink-0[^>]*>\.xlsx<\/span>/);
  });

  it("назва ніде не обрізається трикрапкою (ні на мобільних, ні від sm)", () => {
    expect(html).not.toMatch(/truncate/);
  });

  it("повний текст назви є в DOM без вставок, що ламають читання", () => {
    expect(html.replace(/<[^>]+>/g, "")).toBe(NAME);
  });

  it("назва без розширення не створює порожнього елемента", () => {
    expect(renderToStaticMarkup(<FileName name="Розклад 3" />)).not.toContain("shrink-0");
  });
});
