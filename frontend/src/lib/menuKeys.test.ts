import { describe, expect, it } from "vitest";
import { menuKey, type MenuState } from "./menuKeys";

// Клавіатурна поведінка кнопки з меню за шаблоном WAI-ARIA «Menu Button»: стрілки, Home/End, Esc, Tab. Чиста
// функція: фактичний фокус і DOM перевіряються вручну (чекліст PR), а не цими тестами.

const closed: MenuState = { open: false, active: -1 };
const open = (active: number): MenuState => ({ open: true, active });

describe("menuKey: меню закрите", () => {
  it("стрілка вниз відкриває меню на першому пункті", () => {
    expect(menuKey(closed, "ArrowDown", 3)).toEqual({ state: open(0), preventDefault: true, focusTrigger: false });
  });

  it("стрілка вгору відкриває меню на останньому пункті", () => {
    expect(menuKey(closed, "ArrowUp", 3)).toEqual({ state: open(2), preventDefault: true, focusTrigger: false });
  });

  it("Enter, пробіл і решта клавіш не обробляються: тригер відкриває клік", () => {
    for (const key of ["Enter", " ", "Escape", "Tab", "a"]) {
      expect(menuKey(closed, key, 3)).toEqual({ state: closed, preventDefault: false, focusTrigger: false });
    }
  });
});

describe("menuKey: меню відкрите", () => {
  it("стрілка вниз переходить до наступного пункту й замикається на першому", () => {
    expect(menuKey(open(0), "ArrowDown", 3).state).toEqual(open(1));
    expect(menuKey(open(2), "ArrowDown", 3).state).toEqual(open(0));
  });

  it("стрілка вгору переходить до попереднього й замикається на останньому", () => {
    expect(menuKey(open(2), "ArrowUp", 3).state).toEqual(open(1));
    expect(menuKey(open(0), "ArrowUp", 3).state).toEqual(open(2));
  });

  it("без активного пункту стрілка вниз іде на перший, вгору — на останній", () => {
    expect(menuKey(open(-1), "ArrowDown", 3).state).toEqual(open(0));
    expect(menuKey(open(-1), "ArrowUp", 3).state).toEqual(open(2));
  });

  it("Home і End — перший і останній пункт", () => {
    expect(menuKey(open(1), "Home", 3).state).toEqual(open(0));
    expect(menuKey(open(0), "End", 3).state).toEqual(open(2));
  });

  it("навігація стрілками не дає прокручувати сторінку", () => {
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) {
      expect(menuKey(open(1), key, 3).preventDefault).toBe(true);
    }
  });

  it("Esc закриває меню й повертає фокус на тригер", () => {
    expect(menuKey(open(1), "Escape", 3)).toEqual({ state: closed, preventDefault: true, focusTrigger: true });
  });

  it("Tab закриває меню, а фокус іде далі природно: без повернення на тригер і без блокування", () => {
    expect(menuKey(open(1), "Tab", 3)).toEqual({ state: closed, preventDefault: false, focusTrigger: false });
  });

  it("інші клавіші нічого не змінюють", () => {
    expect(menuKey(open(1), "x", 3)).toEqual({ state: open(1), preventDefault: false, focusTrigger: false });
  });

  it("порожнє меню не реагує на клавіші", () => {
    expect(menuKey(open(-1), "ArrowDown", 0)).toEqual({ state: open(-1), preventDefault: false, focusTrigger: false });
  });
});
