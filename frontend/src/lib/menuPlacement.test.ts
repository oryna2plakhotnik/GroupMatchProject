import { describe, expect, it } from "vitest";
import { menuPlacement } from "./menuPlacement";

// Позиція відкритого меню відносно тригера. Меню лежить у таблиці з прокруткою, тож позиціюється фіксовано (його не
// обрізає overflow контейнера): під тригером, а коли знизу немає місця, а зверху є — над ним. Вирівнювання за правим краєм.

const viewport = { width: 1000, height: 800 };

describe("menuPlacement", () => {
  it("за замовчуванням — під тригером, із відступом 4 px", () => {
    const placement = menuPlacement({ top: 100, bottom: 132, right: 500 }, viewport, 2);
    expect(placement).toEqual({ top: 136, right: 500 });
  });

  it("вирівнюється за правим краєм тригера", () => {
    expect(menuPlacement({ top: 100, bottom: 132, right: 960 }, viewport, 2).right).toBe(40);
  });

  it("знизу не вміщується, зверху вміщується — відкривається над тригером", () => {
    const placement = menuPlacement({ top: 700, bottom: 732, right: 500 }, { width: 1000, height: 780 }, 3);
    expect(placement).toEqual({ bottom: 84, right: 500 });
  });

  it("не вміщується ні знизу, ні зверху — лишається під тригером", () => {
    const placement = menuPlacement({ top: 50, bottom: 82, right: 500 }, { width: 1000, height: 120 }, 5);
    expect(placement).toEqual({ top: 86, right: 500 });
  });

  it("не задає одночасно top і bottom", () => {
    const below = menuPlacement({ top: 100, bottom: 132, right: 500 }, viewport, 2);
    const above = menuPlacement({ top: 700, bottom: 732, right: 500 }, { width: 1000, height: 780 }, 3);
    expect("top" in below && "bottom" in below).toBe(false);
    expect("top" in above && "bottom" in above).toBe(false);
  });
});
