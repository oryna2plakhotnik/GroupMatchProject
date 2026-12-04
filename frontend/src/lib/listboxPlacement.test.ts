import { describe, expect, it } from "vitest";
import { placeListbox } from "./listboxPlacement";

// Список «Початок»/«День» у модальному вікні не повинен обрізатися його прокруткою: він виводиться поверх вікна
// (position: fixed від поля), а місце знаходить placeListbox: нижче поля, а якщо там тісно — вище.

const anchor = { top: 400, bottom: 440, left: 120, width: 200 };

describe("placeListbox", () => {
  it("досить місця знизу: під полем, на ширину поля, без обмеження висоти", () => {
    const p = placeListbox(anchor, 900, 300);
    expect(p).toMatchObject({ side: "down", top: 444, left: 120, width: 200, maxHeight: 300 });
  });

  it("знизу тісно, зверху просторіше: відкривається над полем (прив'язка до нижнього краю)", () => {
    const p = placeListbox(anchor, 600, 300); // знизу 600-440-4-8 = 148, зверху 400-4-8 = 388
    expect(p).toMatchObject({ side: "up", bottom: 600 - 400 + 4, maxHeight: 300 });
  });

  it("тісно з обох боків: обирається просторіша сторона, висота обмежується (з прокруткою)", () => {
    const p = placeListbox({ top: 100, bottom: 140, left: 0, width: 150 }, 260, 500);
    // знизу 260-140-4-8 = 108; зверху 100-4-8 = 88 → вниз із обмеженням
    expect(p.side).toBe("down");
    expect(p.maxHeight).toBe(108);
  });

  it("мінімальна висота не нижча за один-два пункти", () => {
    const p = placeListbox({ top: 20, bottom: 60, left: 0, width: 150 }, 200, 500);
    expect(p.maxHeight).toBeGreaterThanOrEqual(80);
  });

  it("але ніколи не більша за висоту вікна з відступами (поле впритул до краю низького вікна)", () => {
    const p = placeListbox({ top: 20, bottom: 60, left: 0, width: 150 }, 80, 500);
    expect(p.maxHeight).toBeLessThanOrEqual(80 - 2 * 8);
  });
});
