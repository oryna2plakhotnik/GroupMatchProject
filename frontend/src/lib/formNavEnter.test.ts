import { describe, expect, it } from "vitest";
import { enterAction } from "./formNav";

// Що робить Enter у формі заняття: перехід до наступного поля, блокування неявного надсилання на чекбоксах і радіо
// або «не втручатися». Доповнює formNav.test.ts (порядок полів).

const base = { key: "Enter", defaultPrevented: false, composing: false, name: null, inputType: null };

describe("enterAction: Enter у полях форми", () => {
  it("у полі зі списку порядку веде до наступного", () => {
    expect(enterAction({ ...base, name: "day", inputType: null })).toEqual({ type: "focus", name: "start" });
    expect(enterAction({ ...base, name: "weeks", inputType: "text" })).toEqual({ type: "focus", name: "room" });
  });

  it("з «Викладач» веде на кнопку надсилання", () => {
    expect(enterAction({ ...base, name: "teacher", inputType: "text" })).toEqual({ type: "focus", name: "submit" });
  });

  it("на кнопці надсилання нічого не перехоплює: Enter там надсилає форму", () => {
    expect(enterAction({ ...base, name: "submit" })).toBeNull();
  });
});

describe("enterAction: чекбокси груп і радіо типу заняття", () => {
  it("блокує неявне надсилання форми", () => {
    expect(enterAction({ ...base, inputType: "checkbox" })).toEqual({ type: "block" });
    expect(enterAction({ ...base, inputType: "radio" })).toEqual({ type: "block" });
  });

  it("не втручається, якщо Enter уже оброблено", () => {
    expect(enterAction({ ...base, inputType: "checkbox", defaultPrevented: true })).toBeNull();
  });
});

describe("enterAction: коли не втручається", () => {
  it("інша клавіша", () => {
    expect(enterAction({ ...base, key: "Tab", name: "day" })).toBeNull();
    expect(enterAction({ ...base, key: " ", inputType: "checkbox" })).toBeNull();
  });

  it("Enter уже оброблено (вибір пункту списку, додавання групи)", () => {
    expect(enterAction({ ...base, name: "start", defaultPrevented: true })).toBeNull();
  });

  it("введення через IME (composing)", () => {
    expect(enterAction({ ...base, name: "room", composing: true })).toBeNull();
    expect(enterAction({ ...base, inputType: "checkbox", composing: true })).toBeNull();
  });

  it("елемент поза порядком (наприклад, поле назви групи, посилання)", () => {
    expect(enterAction({ ...base, name: null, inputType: "text" })).toBeNull();
    expect(enterAction({ ...base, name: "group-name", inputType: "text" })).toBeNull();
  });
});
