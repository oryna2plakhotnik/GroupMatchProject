import { describe, expect, it } from "vitest";
import { lecturesDataState } from "./groupSummary";
import { lecturesDataView } from "./status";

// «Дані лекцій: повні» з'являється лише після підтвердження розкладу (як «Дані повні» в практичних груп):
// до кнопки «Підтвердити розклад» лекції «не перевірено». Підтвердження групи включає спільні лекції, тож лекції
// вважаються перевіреними, коли підтверджено хоча б одну групу дисципліни; без груп підтвердження немає.

const g = (status: string) => ({ status });

describe("lecturesDataState", () => {
  it("неповні лекції — «неповні» незалежно від підтвердження", () => {
    expect(lecturesDataState(false, [g("UNCHECKED_MISSING_DATA")])).toBe("INCOMPLETE");
    expect(lecturesDataState(false, [g("COMPLETE")])).toBe("INCOMPLETE");
  });

  it("повні лекції, групи не підтверджено — «не перевірено»", () => {
    expect(lecturesDataState(true, [g("UNCHECKED_MISSING_DATA"), g("UNCHECKED_MISSING_DATA")])).toBe("UNCHECKED");
  });

  it("повні лекції й хоча б одна підтверджена група — «повні»", () => {
    expect(lecturesDataState(true, [g("COMPLETE"), g("UNCHECKED_MISSING_DATA")])).toBe("COMPLETE");
  });

  it("груп немає (підтвердити нічого): «повні» не заявляється без підтвердження", () => {
    expect(lecturesDataState(true, [])).toBe("UNCHECKED");
  });
});

describe("lecturesDataView", () => {
  it("підписи: повні, неповні, не перевірено (нейтральний тон, як у неперевіреної групи)", () => {
    expect(lecturesDataView("COMPLETE")).toMatchObject({ tone: "ok", label: "Дані лекцій: повні" });
    expect(lecturesDataView("INCOMPLETE")).toMatchObject({ tone: "warn", label: "Дані лекцій: неповні" });
    expect(lecturesDataView("UNCHECKED")).toMatchObject({ tone: "neu", icon: "dashed", label: "Дані лекцій: не перевірено" });
  });
});
