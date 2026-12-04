import { describe, expect, it } from "vitest";
import { eventFromInside, placeListbox } from "./listboxPlacement";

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

// Ревʼю PR #222: `Node.contains(window)` кидає TypeError, а подія `resize` має `target === window`.
describe("eventFromInside", () => {
  const node = { nodeType: 1 };
  const list = { contains: (n: unknown) => n === node };

  it("подія з вузла всередині списку — так; з іншого вузла — ні", () => {
    expect(eventFromInside(list, node)).toBe(true);
    expect(eventFromInside(list, { nodeType: 9 })).toBe(false); // document
  });

  it("window (target події resize) не є вузлом: `contains` не викликається, відповідь — ні", () => {
    const strict = {
      contains: () => {
        throw new TypeError("parameter 1 is not of type 'Node'");
      },
    };
    expect(eventFromInside(strict, {})).toBe(false);
    expect(eventFromInside(strict, null)).toBe(false);
  });

  it("список ще не змонтовано — ні", () => {
    expect(eventFromInside(null, node)).toBe(false);
  });
});
