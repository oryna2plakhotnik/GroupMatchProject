import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { InputConfirmedDTO } from "../api";
import { PlanListResult } from "./PlanListConfirm";

// Рендер у рядок (середовище node): підсумок підтвердження переліку — живий регіон для екранного зчитувача.

const disciplines = [
  { id: "d1", name: "Бази даних" },
  { id: "d2", name: "Практика" },
];
const groups = [{ id: "g1", disciplineId: "d1", name: "ІНФ-1" }];

function result(over: Partial<InputConfirmedDTO> = {}): InputConfirmedDTO {
  return {
    mutation: { changed: true, affectedEntityIds: [], resultReset: false },
    readiness: "FULL",
    includedDisciplineIds: ["d1"],
    unaccountedDisciplineIds: [],
    uncheckedGroupIds: [],
    issues: [],
    ...over,
  };
}

const render = (r?: InputConfirmedDTO) =>
  renderToStaticMarkup(<PlanListResult result={r} disciplines={disciplines} groups={groups} />);

describe("PlanListResult", () => {
  it("живий регіон role=\"status\" існує й до підтвердження (порожній), щоб зчитувач озвучив появу підсумку", () => {
    // Порожній регіон без вмісту й схований класом empty:hidden, щоб не додавати відступ між блоками.
    expect(render(undefined)).toBe('<div role="status" class="empty:hidden"></div>');
  });

  it("повні дані: підсумок усередині role=\"status\", без попередження про часткову перевірку", () => {
    const html = render(result());
    expect(html).toMatch(/role="status"[^>]*>.*Перелік дисциплін підтверджено/s);
    expect(html).toContain("Враховано (1)");
    expect(html).toContain("Бази даних");
    expect(html).not.toContain("Не враховано");
    expect(html).not.toContain("Аналіз буде частковим");
    expect(html).not.toContain("Дані повні");
  });

  it("часткові дані: показує не враховані дисципліни, неперевірені групи й попередження про часткову перевірку", () => {
    const html = render(
      result({ readiness: "PARTIAL", unaccountedDisciplineIds: ["d2"], uncheckedGroupIds: ["g1"] }),
    );
    expect(html).toContain("Не враховано (1)");
    expect(html).toContain("Практика");
    expect(html).toContain("Неперевірені групи (1)");
    expect(html).toContain("Бази даних, група ІНФ-1");
  });

  it("не дублює статус готовності й попередження про частковий аналіз: вони вже є в нижній панелі", () => {
    const html = render(result({ readiness: "PARTIAL", unaccountedDisciplineIds: ["d2"] }));
    expect(html).not.toContain("Дані неповні");
    expect(html).not.toContain("Аналіз буде частковим");
  });

  it("повторне підтвердження без змін: повідомляє, що перелік уже було підтверджено", () => {
    const mutation = { changed: false, affectedEntityIds: [], resultReset: false };
    expect(render(result({ mutation }))).toContain("Перелік уже було підтверджено");
  });

  it("ID, якого немає в поточних даних, пропускається", () => {
    const html = render(result({ includedDisciplineIds: ["d1", "unknown"] }));
    expect(html).toContain("Враховано (1)");
  });
});
