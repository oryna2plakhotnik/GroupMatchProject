import { describe, expect, it } from "vitest";
import { listBadge, selectionSurvives } from "./listBadge";

// Значок дисципліни в списку: один найважливіший стан замість двох чипів (повні відомості — у деталях).
// Стани визначає backend; тут лише вибір, який із них показати.

describe("listBadge", () => {
  it("підтверджена відсутність занять", () => {
    expect(listBadge("NO_SCHEDULED_CLASSES", true)).toBe("no-classes");
  });

  it("потрібне рішення щодо відповідника", () => {
    expect(listBadge("NEEDS_MATCHING_CONFIRMATION", false)).toBe("needs-matching");
  });

  it("відповідника в розкладах немає", () => {
    expect(listBadge("NOT_FOUND_IN_SCHEDULE", false)).toBe("not-found");
  });

  it("відповідник підтверджено: показується повнота даних", () => {
    expect(listBadge("CONFIRMED", true)).toBe("complete");
    expect(listBadge("CONFIRMED", false)).toBe("incomplete");
  });

  it("невідомий статус не ховає неповноту", () => {
    expect(listBadge("SOMETHING_NEW", false)).toBe("incomplete");
    expect(listBadge("SOMETHING_NEW", true)).toBe("complete");
  });
});

describe("selectionSurvives", () => {
  it("вибрана лишається у відфільтрованому списку", () => {
    expect(selectionSurvives("b", ["a", "b"])).toBe(true);
  });

  it("вибрана зникне зі списку", () => {
    expect(selectionSurvives("c", ["a", "b"])).toBe(false);
  });

  it("нічого не вибрано — нічого втрачати", () => {
    expect(selectionSurvives(null, ["a"])).toBe(true);
  });
});
