import { describe, expect, it } from "vitest";
import {
  filterCounts,
  initialFilter,
  initialSelection,
  matchesFilter,
  neighbours,
  reconcileSelection,
  takeSnapshot,
  visibleDisciplines,
} from "./disciplineList";

// Чиста логіка списку дисциплін Master-Detail на /check: фільтри «Усі / Потребують дій / Повні», вибір активної
// дисципліни та навігація. Які дисципліни «потребують дій» і які повні, визначає backend (`needsAttention`,
// `DisciplineDTO.dataComplete`); тут лише відбір і порядок для показу (INV-01).

const d = (id: string, dataComplete: boolean) => ({ id, dataComplete });

// d1, d2 — потребують дій; d3 — повна, але в переліку прогалин; d4, d5 — повні.
const all = [d("d1", false), d("d2", false), d("d3", true), d("d4", true), d("d5", true)];
const attention = new Set(["d1", "d2", "d3"]);
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("filterCounts", () => {
  it("рахує всі, ті що потребують дій, і повні — незалежно одне від одного", () => {
    expect(filterCounts(all, attention)).toEqual({ all: 5, attention: 3, complete: 3 });
  });

  it("повна дисципліна з прогалиною рахується і в «потребують дій», і в «повних»", () => {
    const counts = filterCounts(all, attention);
    expect(counts.attention + counts.complete).toBeGreaterThan(counts.all);
  });

  it("порожній перелік дає нулі", () => {
    expect(filterCounts([], new Set())).toEqual({ all: 0, attention: 0, complete: 0 });
  });

  it("ідентифікатор у множині «потребують дій», якого немає в переліку, не рахується", () => {
    expect(filterCounts([d("d1", false)], new Set(["d1", "ghost"])).attention).toBe(1);
  });
});

describe("matchesFilter", () => {
  it("«Усі» пропускає будь-яку дисципліну", () => {
    expect(matchesFilter("all", d("d1", false), attention)).toBe(true);
    expect(matchesFilter("all", d("d4", true), attention)).toBe(true);
  });

  it("«Потребують дій» — за множиною, а не за dataComplete", () => {
    expect(matchesFilter("attention", d("d3", true), attention)).toBe(true);
    expect(matchesFilter("attention", d("d4", true), attention)).toBe(false);
  });

  it("«Повні» — за dataComplete", () => {
    expect(matchesFilter("complete", d("d4", true), attention)).toBe(true);
    expect(matchesFilter("complete", d("d1", false), attention)).toBe(false);
  });
});

describe("initialFilter", () => {
  it("є дисципліни, що потребують дій, — починаємо з них", () => {
    expect(initialFilter(2)).toBe("attention");
  });

  it("таких немає — показуємо всі", () => {
    expect(initialFilter(0)).toBe("all");
  });
});

describe("visibleDisciplines", () => {
  it("«Усі» — весь перелік у початковому порядку", () => {
    const snapshot = takeSnapshot("all", all, attention);
    expect(ids(visibleDisciplines(all, snapshot, attention))).toEqual(["d1", "d2", "d3", "d4", "d5"]);
  });

  it("«Потребують дій» — лише такі, у початковому порядку (без пересортування)", () => {
    const snapshot = takeSnapshot("attention", all, attention);
    expect(ids(visibleDisciplines(all, snapshot, attention))).toEqual(["d1", "d2", "d3"]);
  });

  it("«Повні» — лише повні", () => {
    const snapshot = takeSnapshot("complete", all, attention);
    expect(ids(visibleDisciplines(all, snapshot, attention))).toEqual(["d3", "d4", "d5"]);
  });

  it("виправлена дисципліна лишається в списку «Потребують дій» до наступного входу в режим", () => {
    const snapshot = takeSnapshot("attention", all, attention);
    // d1 виправлено: тепер вона повна й більше не потребує дій.
    const fixed = all.map((x) => (x.id === "d1" ? d("d1", true) : x));
    const stillAttention = new Set(["d2", "d3"]);
    expect(ids(visibleDisciplines(fixed, snapshot, stillAttention))).toEqual(["d1", "d2", "d3"]);
  });

  it("новий знімок після виправлення вже не містить виправлену дисципліну", () => {
    const fixed = all.map((x) => (x.id === "d1" ? d("d1", true) : x));
    const stillAttention = new Set(["d2", "d3"]);
    const snapshot = takeSnapshot("attention", fixed, stillAttention);
    expect(ids(visibleDisciplines(fixed, snapshot, stillAttention))).toEqual(["d2", "d3"]);
  });

  it("дисципліна, що стала підходити фільтру після знімка, з'являється лише після нового входу в режим", () => {
    const snapshot = takeSnapshot("complete", all, attention);
    const fixed = all.map((x) => (x.id === "d1" ? d("d1", true) : x));
    expect(ids(visibleDisciplines(fixed, snapshot, attention))).toEqual(["d3", "d4", "d5"]);
  });

  it("дисципліна, додана після знімка, показується, якщо підходить фільтру зараз", () => {
    const snapshot = takeSnapshot("attention", all, attention);
    const withNew = [...all, d("d6", false)];
    expect(ids(visibleDisciplines(withNew, snapshot, new Set([...attention, "d6"])))).toEqual([
      "d1",
      "d2",
      "d3",
      "d6",
    ]);
  });

  it("дисципліна, додана після знімка, не показується, якщо фільтру не підходить", () => {
    const snapshot = takeSnapshot("attention", all, attention);
    const withNew = [...all, d("d6", true)];
    expect(ids(visibleDisciplines(withNew, snapshot, attention))).toEqual(["d1", "d2", "d3"]);
  });

  it("дисципліна, що зникла з даних, зі списку зникає", () => {
    const snapshot = takeSnapshot("attention", all, attention);
    const without = all.filter((x) => x.id !== "d2");
    expect(ids(visibleDisciplines(without, snapshot, attention))).toEqual(["d1", "d3"]);
  });

  it("не змінює вхідний масив", () => {
    const input = [...all];
    visibleDisciplines(input, takeSnapshot("attention", input, attention), attention);
    expect(ids(input)).toEqual(["d1", "d2", "d3", "d4", "d5"]);
  });
});

describe("initialSelection", () => {
  it("перша дисципліна, що потребує дій", () => {
    const visible = [d("d4", true), d("d2", false), d("d1", false)];
    expect(initialSelection(visible, attention)).toBe("d2");
  });

  it("таких немає — перша у списку", () => {
    expect(initialSelection([d("d4", true), d("d5", true)], new Set())).toBe("d4");
  });

  it("порожній список — нічого не вибрано", () => {
    expect(initialSelection([], attention)).toBeNull();
  });
});

describe("reconcileSelection", () => {
  const before = ["a", "b", "c", "d"];

  it("вибрана дисципліна лишається, поки вона в списку", () => {
    expect(reconcileSelection("b", before, ["a", "b", "d"])).toBe("b");
  });

  it("вибрана зникла — береться наступна за нею", () => {
    expect(reconcileSelection("b", before, ["a", "c", "d"])).toBe("c");
  });

  it("зникла остання — береться попередня", () => {
    expect(reconcileSelection("d", before, ["a", "b", "c"])).toBe("c");
  });

  it("зникла разом із наступними — береться найближча попередня", () => {
    expect(reconcileSelection("c", before, ["a", "b"])).toBe("b");
  });

  it("нічого не вибрано — перша у списку", () => {
    expect(reconcileSelection(null, before, ["x", "y"])).toBe("x");
  });

  it("вибрана була відсутня в попередньому списку — перша у списку", () => {
    expect(reconcileSelection("zz", before, ["x", "y"])).toBe("x");
  });

  it("список став порожнім — нічого не вибрано", () => {
    expect(reconcileSelection("b", before, [])).toBeNull();
  });
});

describe("neighbours", () => {
  const list = ["a", "b", "c"];

  it("посередині: є і попередня, і наступна, позиція рахується з одиниці", () => {
    expect(neighbours(list, "b")).toEqual({ previousId: "a", nextId: "c", position: 2, total: 3 });
  });

  it("перша: попередньої немає", () => {
    expect(neighbours(list, "a")).toEqual({ previousId: null, nextId: "b", position: 1, total: 3 });
  });

  it("остання: наступної немає", () => {
    expect(neighbours(list, "c")).toEqual({ previousId: "b", nextId: null, position: 3, total: 3 });
  });

  it("єдина: навігації немає", () => {
    expect(neighbours(["a"], "a")).toEqual({ previousId: null, nextId: null, position: 1, total: 1 });
  });

  it("вибраної немає в списку або нічого не вибрано — null", () => {
    expect(neighbours(list, "zz")).toBeNull();
    expect(neighbours(list, null)).toBeNull();
  });
});
