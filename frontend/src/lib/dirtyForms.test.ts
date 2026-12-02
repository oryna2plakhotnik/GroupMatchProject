import { describe, expect, it } from "vitest";
import { createDirtyStore, hasUnsaved, leaveDecision, type DirtyEntry } from "./dirtyForms";

// Єдиний реєстр незбережених форм: його використовують і закриття модальних вікон, і майбутній захист переходів
// (інша дисципліна, «Нова сесія», запуск аналізу). Реєстр — чиста структура без React.

const entry = (over: Partial<DirtyEntry> = {}): DirtyEntry => ({
  scope: "page",
  label: "Форма",
  dirty: true,
  createdGroups: 0,
  ...over,
});

describe("createDirtyStore", () => {
  it("зберігає записи за ідентифікатором і замінює запис тієї самої форми", () => {
    const store = createDirtyStore();
    store.set("a", entry({ label: "A" }));
    store.set("a", entry({ label: "A2" }));
    expect(store.entries().map((e) => e.label)).toEqual(["A2"]);
  });

  it("видалення прибирає запис; видалення відсутнього нічого не ламає", () => {
    const store = createDirtyStore();
    store.set("a", entry());
    store.remove("a");
    store.remove("ghost");
    expect(store.entries()).toEqual([]);
  });

  it("повертає копію: зовнішня зміна не псує реєстр", () => {
    const store = createDirtyStore();
    store.set("a", entry());
    store.entries().pop();
    expect(store.entries()).toHaveLength(1);
  });
});

describe("hasUnsaved", () => {
  it("є, лише коли хоча б одна форма брудна", () => {
    expect(hasUnsaved([])).toBe(false);
    expect(hasUnsaved([entry({ dirty: false })])).toBe(false);
    expect(hasUnsaved([entry({ dirty: false }), entry()])).toBe(true);
  });
});

describe("leaveDecision", () => {
  it("немає форм — можна йти", () => {
    expect(leaveDecision([], undefined, false)).toMatchObject({ kind: "close", labels: [] });
  });

  it("брудна форма — підтвердження з її назвою для діалогу", () => {
    const decision = leaveDecision([entry({ label: "Нова назва групи 1" })], undefined, false);
    expect(decision).toMatchObject({ kind: "confirm", labels: ["Нова назва групи 1"] });
  });

  it("кілька брудних форм перелічено всі, чисті не перелічено", () => {
    const decision = leaveDecision(
      [entry({ label: "A" }), entry({ label: "B", dirty: false }), entry({ label: "C" })],
      undefined,
      false,
    );
    expect(decision.labels).toEqual(["A", "C"]);
  });

  it("область видимості: закриття модального вікна враховує лише його форми", () => {
    const entries = [entry({ scope: "modal-1", label: "Заняття" }), entry({ scope: "page", label: "Тижні" })];
    expect(leaveDecision(entries, "modal-1", false).labels).toEqual(["Заняття"]);
    expect(leaveDecision(entries, "modal-2", false)).toMatchObject({ kind: "close" });
  });

  it("без області враховуються всі форми (перехід із сторінки)", () => {
    const entries = [entry({ scope: "modal-1", label: "Заняття" }), entry({ scope: "page", label: "Тижні" })];
    expect(leaveDecision(entries, undefined, false).labels).toEqual(["Заняття", "Тижні"]);
  });

  it("створені групи сумуються й потрапляють у попередження", () => {
    const decision = leaveDecision(
      [entry({ dirty: false, createdGroups: 1 }), entry({ createdGroups: 2 })],
      undefined,
      false,
    );
    expect(decision).toMatchObject({ kind: "confirm" });
    expect(decision.kind === "confirm" && decision.createdGroupNotice).toContain("3");
  });

  it("під час збереження перехід заблоковано", () => {
    expect(leaveDecision([entry()], undefined, true)).toMatchObject({ kind: "blocked" });
  });
});
