import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BottomBarPortal } from "./BottomBarSlot";

// Рендер у рядок (node, без jsdom): портал у реальний елемент слота перевіряється вручну на /check.

describe("BottomBarPortal", () => {
  it("без слота (поза Layout або до його монтування) нічого не виводить", () => {
    expect(renderToStaticMarkup(<BottomBarPortal>Панель дій</BottomBarPortal>)).toBe("");
  });
});
