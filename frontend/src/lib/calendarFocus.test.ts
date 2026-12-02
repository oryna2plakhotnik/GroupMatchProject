import { describe, expect, it } from "vitest";
import { lesson } from "../dev/fixtures/analysis/builders";
import { clearsFocus, FOCUS_TARGET_ATTR, toggleDisciplineFocus, toggleFocus } from "./calendarFocus";

const practice = lesson({ id: "p1", disciplineId: "dA", groupIds: ["gA1"] });
const other = lesson({ id: "p2", disciplineId: "dB", groupIds: ["gB1"] });
const lecture = lesson({ id: "lec", disciplineId: "dA", groupIds: ["gA1", "gA2"], type: "LECTURE" });

describe("toggleFocus: клік по занятті підсвічує його групу, повторний клік знімає", () => {
  it("перший клік — підсвічення групи заняття й дисципліни", () => {
    expect(toggleFocus(null, practice)).toEqual({ key: "p1", disciplineId: "dA", groupIds: ["gA1"] });
  });

  it("спільна лекція підсвічує всі свої групи", () => {
    expect(toggleFocus(null, lecture)?.groupIds).toEqual(["gA1", "gA2"]);
  });

  it("клік по тому самому занятті знімає підсвічення", () => {
    expect(toggleFocus(toggleFocus(null, practice), practice)).toBeNull();
  });

  it("клік по іншому занятті переносить підсвічення", () => {
    expect(toggleFocus(toggleFocus(null, practice), other)).toEqual({ key: "p2", disciplineId: "dB", groupIds: ["gB1"] });
  });
});

describe("clearsFocus: клік деінде скидає підсвічення, клік по занятті календаря — ні", () => {
  const target = (inside: boolean) => ({ closest: (selector: string) => (inside && selector === `[${FOCUS_TARGET_ATTR}]` ? {} : null) });

  it("клік поза заняттями календаря скидає", () => {
    expect(clearsFocus(target(false))).toBe(true);
  });

  it("клік по занятті календаря чи картці дисципліни не скидає (ними керує toggleFocus / toggleDisciplineFocus)", () => {
    expect(clearsFocus(target(true))).toBe(false);
  });

  it("рев'ю PR #201 №10: клік по кнопці чи посиланню (збереження звіту, перемикач тижня) підсвічення не скидає", () => {
    const control = { closest: (selector: string) => (selector === "button, a" ? {} : null) };
    expect(clearsFocus(control)).toBe(false);
  });

  it("порожня ціль (не елемент) теж скидає", () => {
    expect(clearsFocus(null)).toBe(true);
    expect(clearsFocus({})).toBe(true);
  });
});

describe("toggleDisciplineFocus: клік по картці дисципліни підсвічує всі її групи в календарі", () => {
  const groups = ["gA1", "gA2", "gA3"];

  it("перший клік — підсвічення дисципліни з усіма її групами", () => {
    expect(toggleDisciplineFocus(null, "dA", groups)).toEqual({ key: "discipline:dA", disciplineId: "dA", groupIds: groups });
  });

  it("повторний клік по тій самій картці знімає підсвічення", () => {
    expect(toggleDisciplineFocus(toggleDisciplineFocus(null, "dA", groups), "dA", groups)).toBeNull();
  });

  it("клік по іншій картці або по занятті переносить підсвічення; ключі заняття й дисципліни не збігаються", () => {
    const lessonFocus = toggleFocus(null, practice);
    expect(toggleDisciplineFocus(lessonFocus, "dA", groups)?.key).toBe("discipline:dA");
    expect(toggleFocus(toggleDisciplineFocus(null, "dA", groups), practice)?.key).toBe("p1");
  });
});
