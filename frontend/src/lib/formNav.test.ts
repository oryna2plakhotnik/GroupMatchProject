import { describe, expect, it } from "vitest";
import { LESSON_FIELD_ORDER, nextFocusName } from "./formNav";

// Enter у полях форми заняття переводить фокус до наступного поля й не надсилає форму;
// надсилає її лише кнопка «Додати заняття» (останній елемент порядку).

describe("порядок полів форми заняття", () => {
  it("День → Початок → Кінець → Тижні → Аудиторія → Викладач → кнопка надсилання", () => {
    expect([...LESSON_FIELD_ORDER]).toEqual(["day", "start", "end", "weeks", "room", "teacher", "submit"]);
  });
});

describe("nextFocusName: куди переходить фокус після Enter", () => {
  it.each([
    ["day", "start"],
    ["start", "end"],
    ["end", "weeks"],
    ["weeks", "room"],
    ["room", "teacher"],
    ["teacher", "submit"],
  ])("%s → %s", (current, next) => {
    expect(nextFocusName(LESSON_FIELD_ORDER, current)).toBe(next);
  });

  it("з кнопки надсилання не переходить нікуди: Enter там надсилає форму", () => {
    expect(nextFocusName(LESSON_FIELD_ORDER, "submit")).toBeNull();
  });

  it("для елемента поза порядком (посилання, чекбокси, кнопки груп) нічого не перехоплює", () => {
    expect(nextFocusName(LESSON_FIELD_ORDER, "")).toBeNull();
    expect(nextFocusName(LESSON_FIELD_ORDER, "group-name")).toBeNull();
  });

  it("порожній порядок нічого не перехоплює", () => {
    expect(nextFocusName([], "day")).toBeNull();
  });
});
