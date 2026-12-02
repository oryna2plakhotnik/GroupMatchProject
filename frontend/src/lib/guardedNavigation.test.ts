import { describe, expect, it } from "vitest";
import { shouldIntercept } from "./guardedNavigation";

// Звичайний клік по внутрішньому посиланню проходить через захист незбережених змін. Клік зі службовою клавішею чи
// середньою кнопкою відкриває нову вкладку: поточну сторінку він не покидає, тож його не перехоплюємо.

const click = (over: Partial<Parameters<typeof shouldIntercept>[0]> = {}) => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  ...over,
});

describe("shouldIntercept", () => {
  it("звичайний лівий клік перехоплюється", () => {
    expect(shouldIntercept(click())).toBe(true);
  });

  it.each([["metaKey"], ["ctrlKey"], ["shiftKey"], ["altKey"]])("клік із %s не перехоплюється", (key) => {
    expect(shouldIntercept(click({ [key]: true }))).toBe(false);
  });

  it("середня й права кнопки не перехоплюються", () => {
    expect(shouldIntercept(click({ button: 1 }))).toBe(false);
    expect(shouldIntercept(click({ button: 2 }))).toBe(false);
  });

  it("уже оброблений клік (defaultPrevented) не перехоплюється вдруге", () => {
    expect(shouldIntercept(click({ defaultPrevented: true }))).toBe(false);
  });
});
