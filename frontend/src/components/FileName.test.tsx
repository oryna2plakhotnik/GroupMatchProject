import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FileName from "./FileName";

// Назва файлу в рядку: обрізається з трикрапкою, розширення не втрачається, повна назва доступна
// (title для миші, текст у DOM для читачів екрана, на вузькому екрані — без обрізання).

const NAME = "schedule_faculty_of_informatics_autumn_2025.xlsx";

describe("FileName", () => {
  const html = renderToStaticMarkup(<FileName name={NAME} />);

  it("повна назва — в атрибуті title", () => {
    expect(html).toContain(`title="${NAME}"`);
  });

  it("основна частина обрізається, розширення винесено в окремий елемент, що не стискається", () => {
    expect(html).toMatch(/<span[^>]*sm:truncate[^>]*>schedule_faculty_of_informatics_autumn_2025<\/span>/);
    expect(html).toMatch(/<span[^>]*shrink-0[^>]*>\.xlsx<\/span>/);
  });

  it("на мобільних назва не обрізається: клас truncate діє лише від sm", () => {
    expect(html).not.toMatch(/class="[^"]*(?<!sm:)\btruncate\b/);
  });

  it("повний текст назви є в DOM без вставок, що ламають читання", () => {
    expect(html.replace(/<[^>]+>/g, "")).toBe(NAME);
  });

  it("назва без розширення не створює порожнього елемента", () => {
    expect(renderToStaticMarkup(<FileName name="Розклад 3" />)).not.toContain("shrink-0");
  });
});
