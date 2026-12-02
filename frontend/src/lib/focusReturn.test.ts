import { describe, expect, it } from "vitest";
import { firstExistingId, neighbourIds, removalFocusCandidates } from "./focusReturn";

// Куди повернути фокус, коли елемент, що його відкрив, зник (видалено групу чи заняття). Фокус не губиться на <body>:
// найближчий наступний сусід, потім попередній, потім запасні елементи, і нарешті заголовок деталей (null).

describe("neighbourIds", () => {
  const ids = ["a", "b", "c", "d"];

  it("спершу наступні за видаленим, потім попередні від найближчого", () => {
    expect(neighbourIds(ids, "b")).toEqual(["c", "d", "a"]);
  });

  it("видалено останній — лише попередні від найближчого", () => {
    expect(neighbourIds(ids, "d")).toEqual(["c", "b", "a"]);
  });

  it("видалено перший — лише наступні", () => {
    expect(neighbourIds(ids, "a")).toEqual(["b", "c", "d"]);
  });

  it("видаленого немає в переліку — порожньо", () => {
    expect(neighbourIds(ids, "x")).toEqual([]);
  });

  it("єдиний елемент — сусідів немає", () => {
    expect(neighbourIds(["a"], "a")).toEqual([]);
  });
});

describe("removalFocusCandidates", () => {
  it("сусіди, потім запасні, і наприкінці заголовок (null)", () => {
    expect(removalFocusCandidates("b", ["a", "b", "c"], ["group-menu"])).toEqual(["c", "a", "group-menu", null]);
  });

  it("сусідів немає — одразу запасні, потім заголовок", () => {
    expect(removalFocusCandidates("a", ["a"], ["group-menu"])).toEqual(["group-menu", null]);
  });

  it("без запасних завжди завершується заголовком", () => {
    expect(removalFocusCandidates("a", ["a"], [])).toEqual([null]);
  });
});

describe("firstExistingId", () => {
  const exists = (present: string[]) => (id: string) => present.includes(id);

  it("перший наявний у DOM", () => {
    expect(firstExistingId(["a", "b", "c"], exists(["b", "c"]))).toBe("b");
  });

  it("null — заголовок: повертається, коли жоден елемент не знайдено раніше", () => {
    expect(firstExistingId(["a", null], exists([]))).toBeNull();
  });

  it("елемент після null не розглядається", () => {
    expect(firstExistingId([null, "a"], exists(["a"]))).toBeNull();
  });

  it("жодного кандидата — undefined", () => {
    expect(firstExistingId([], exists(["a"]))).toBeUndefined();
    expect(firstExistingId(["a"], exists([]))).toBeUndefined();
  });
});
