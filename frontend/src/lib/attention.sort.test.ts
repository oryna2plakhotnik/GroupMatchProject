import { describe, expect, it } from "vitest";
import type { DisciplineDTO } from "../api";
import { sortByAttention } from "./attention";

const d = (id: string) => ({ id }) as DisciplineDTO;

describe("sortByAttention", () => {
  it("ставить дисципліни зі знімка першими, зберігаючи відносний порядок у кожній частині", () => {
    const list = [d("a"), d("b"), d("c"), d("d")];
    expect(sortByAttention(list, new Set(["b", "d"])).map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("порожній знімок не змінює порядок", () => {
    const list = [d("a"), d("b")];
    expect(sortByAttention(list, new Set()).map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("не змінює вхідний масив", () => {
    const list = [d("a"), d("b")];
    sortByAttention(list, new Set(["b"]));
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("порядок залежить лише від знімка: виправлена дисципліна лишається на місці", () => {
    const list = [d("a"), d("b"), d("c")];
    const snapshot = new Set(["b"]);
    const before = sortByAttention(list, snapshot).map((x) => x.id);
    // Дисципліна «b» виправлена: живий набір порожній, але знімок той самий — порядок не змінюється.
    const after = sortByAttention(list, snapshot).map((x) => x.id);
    expect(after).toEqual(before);
    expect(after[0]).toBe("b");
  });
});
