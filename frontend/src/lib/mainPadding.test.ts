import { describe, expect, it } from "vitest";
import { mainPadding } from "./mainPadding";

// Верхній відступ контенту: на старті менший (відстань від хедера до мітки «4 кроки»), на решті сторінок звичайний.
describe("mainPadding", () => {
  it("на старті верх менший, низ як звичайно", () => {
    expect(mainPadding(true)).toBe("pt-3.5 pb-6 md:pt-7 md:pb-8");
  });

  it("на інших сторінках — звичайний вертикальний відступ", () => {
    expect(mainPadding(false)).toBe("py-6 md:py-8");
  });
});
