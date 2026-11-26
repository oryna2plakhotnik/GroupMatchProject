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
    mutation: { changed: true },
    readiness: "FULL",
    includedDisciplineIds: ["d1"],
    unaccountedDisciplineIds: [],
    uncheckedGroupIds: [],
    issues: [],
    ...over,
  } as unknown as InputConfirmedDTO;
}

const render = (r?: InputConfirmedDTO) =>
  renderToStaticMarkup(<PlanListResult result={r} disciplines={disciplines} groups={groups} />);

describe("PlanListResult", () => {
  it("живий регіон role=\"status\" існує й до підтвердження (порожній), щоб зчитувач озвучив появу підсумку", () => {
    const html = render(undefined);
    expect(html).toContain('role="status"');
    expect(html).not.toContain("Перелік дисциплін підтверджено");
  });

  it("повні дані: підсумок усередині role=\"status\", без попередження про часткову перевірку", () => {
    const html = render(result());
    expect(html).toMatch(/role="status"[^>]*>.*Перелік дисциплін підтверджено/s);
    expect(html).toContain("Враховано (1)");
    expect(html).toContain("Бази даних");
    expect(html).not.toContain("Не враховано");
    expect(html).not.toContain("Аналіз буде частковим");
  });

  it("часткові дані: показує не враховані дисципліни, неперевірені групи й попередження про часткову перевірку", () => {
    const html = render(
      result({ readiness: "PARTIAL", unaccountedDisciplineIds: ["d2"], uncheckedGroupIds: ["g1"] }),
    );
    expect(html).toContain("Не враховано (1)");
    expect(html).toContain("Практика");
    expect(html).toContain("Неперевірені групи (1)");
    expect(html).toContain("Бази даних, група ІНФ-1");
    expect(html).toContain("Аналіз буде частковим");
  });

  it("повторне підтвердження без змін: повідомляє, що перелік уже було підтверджено", () => {
    expect(render(result({ mutation: { changed: false } } as Partial<InputConfirmedDTO>))).toContain(
      "Перелік уже було підтверджено",
    );
  });

  it("ID, якого немає в поточних даних, пропускається", () => {
    const html = render(result({ includedDisciplineIds: ["d1", "unknown"] }));
    expect(html).toContain("Враховано (1)");
  });
});
