import { describe, expect, it } from "vitest";
import { CONFIRM_LABELS, EDIT_TOGGLE_OPEN } from "./labels";
import type { GroupDTO } from "../api";
import { disciplineActions, groupActions, groupConfirmAction, lessonActions, type MenuAction } from "./menuActions";

// Дії контекстних меню (E5): що саме в меню групи, заняття й дисципліни. Меню лише збирає дії, які вже є в застосунку:
// нових можливостей воно не додає. Кожна дія має контекстну доступну назву (WCAG 2.5.3: видимий підпис входить у неї).

const labelInName = (actions: MenuAction[]) =>
  actions.filter((a) => a.ariaLabel !== undefined).every((a) => a.ariaLabel!.includes(a.label));

describe("groupActions", () => {
  const actions = groupActions("1", "Алгебра");

  it("перейменування й видалення групи, у такому порядку", () => {
    expect(actions.map((a) => a.id)).toEqual(["rename", "delete"]);
    expect(actions.map((a) => a.label)).toEqual(["Перейменувати групу", "Видалити групу"]);
  });

  it("доступні назви називають групу й дисципліну", () => {
    expect(actions.map((a) => a.ariaLabel)).toEqual(["Перейменувати групу 1: Алгебра", "Видалити групу 1: Алгебра"]);
  });

  it("лише видалення позначено деструктивним; обидві дії доступні", () => {
    expect(actions.map((a) => Boolean(a.destructive))).toEqual([false, true]);
    expect(actions.every((a) => a.disabledReason === undefined)).toBe(true);
  });

  it("видимий підпис входить у доступну назву", () => {
    expect(labelInName(actions)).toBe(true);
  });
});

describe("lessonActions", () => {
  const actions = lessonActions("практичне, Вт 10:00");

  it("зміна й видалення заняття, у такому порядку", () => {
    expect(actions.map((a) => a.id)).toEqual(["edit", "delete"]);
    expect(actions.map((a) => a.label)).toEqual(["Змінити заняття", "Видалити заняття"]);
  });

  it("доступні назви називають заняття: тип, день і початок", () => {
    expect(actions.map((a) => a.ariaLabel)).toEqual([
      "Змінити заняття: практичне, Вт 10:00",
      "Видалити заняття: практичне, Вт 10:00",
    ]);
  });

  it("для спільної лекції назва відповідна", () => {
    const lecture = lessonActions("спільна лекція, Пн 08:30");
    expect(lecture[0]?.ariaLabel).toBe("Змінити заняття: спільна лекція, Пн 08:30");
  });

  it("лише видалення деструктивне; видимий підпис входить у доступну назву", () => {
    expect(actions.map((a) => Boolean(a.destructive))).toEqual([false, true]);
    expect(labelInName(actions)).toBe(true);
  });
});

describe("disciplineActions", () => {
  const base = {
    disciplineName: "Алгебра",
    hasSessionSemester: true,
    status: "CONFIRMED",
    canDeclareNoClasses: true,
    emptyPanel: false,
  };

  it("зміна типу чи семестру й «Немає планових занять»", () => {
    const actions = disciplineActions(base);
    expect(actions.map((a) => a.id)).toEqual(["edit-type-semester", "no-classes"]);
    expect(actions.map((a) => a.label)).toEqual([EDIT_TOGGLE_OPEN, CONFIRM_LABELS.noClasses]);
  });

  it("«Немає планових занять» доступна, коли немає підтверджених груп, і названа з дисципліною", () => {
    const noClasses = disciplineActions(base).find((a) => a.id === "no-classes");
    expect(noClasses?.disabledReason).toBeUndefined();
    expect(noClasses?.ariaLabel).toBe("Немає планових занять: Алгебра");
  });

  it("є підтверджена група: пункт лишається, але заблокований із поясненням, як дійти до дії", () => {
    const noClasses = disciplineActions({ ...base, canDeclareNoClasses: false }).find((a) => a.id === "no-classes");
    expect(noClasses?.disabledReason).toBe(CONFIRM_LABELS.noClassesHidden);
  });

  it("для NEEDS_MATCHING_CONFIRMATION і NOT_FOUND_IN_SCHEDULE із групами пункт теж є", () => {
    for (const status of ["NEEDS_MATCHING_CONFIRMATION", "NOT_FOUND_IN_SCHEDULE"]) {
      expect(disciplineActions({ ...base, status }).map((a) => a.id)).toContain("no-classes");
    }
  });

  it("NO_SCHEDULED_CLASSES: пункту немає, бо «Повернути регулярні заняття» — видима кнопка", () => {
    const ids = disciplineActions({ ...base, status: "NO_SCHEDULED_CLASSES" }).map((a) => a.id);
    expect(ids).not.toContain("no-classes");
  });

  it("порожня дисципліна з панеллю стану: дія є в самій панелі, тож у меню її немає", () => {
    const ids = disciplineActions({ ...base, status: "NOT_FOUND_IN_SCHEDULE", emptyPanel: true }).map((a) => a.id);
    expect(ids).not.toContain("no-classes");
  });

  it("без семестру сесії зміни типу чи семестру немає", () => {
    expect(disciplineActions({ ...base, hasSessionSemester: false }).map((a) => a.id)).toEqual(["no-classes"]);
  });

  it("дій немає — порожній перелік (меню не потрібне)", () => {
    expect(disciplineActions({ ...base, hasSessionSemester: false, emptyPanel: true })).toEqual([]);
  });

  it("жодна дія не видаляє дисципліну ІНП", () => {
    const labels = disciplineActions(base).map((a) => a.label.toLowerCase());
    expect(labels.some((l) => l.includes("видалити"))).toBe(false);
  });

  it("ідентифікатори унікальні, видимий підпис входить у доступну назву", () => {
    const actions = disciplineActions(base);
    expect(new Set(actions.map((a) => a.id)).size).toBe(actions.length);
    expect(labelInName(actions)).toBe(true);
  });
});

const menuGroup = (status: string) => ({ id: "g1", name: "a", status }) as unknown as GroupDTO;

describe("groupConfirmAction (меню групи)", () => {
  it("непідтверджена група: «Підтвердити склад занять», підтверджена: «Скасувати підтвердження»", () => {
    expect(groupConfirmAction(menuGroup("UNCHECKED_MISSING_DATA"), "Алгебра")).toMatchObject({
      id: "confirm",
      label: "Підтвердити склад занять",
      ariaLabel: "Підтвердити склад занять: група a, Алгебра",
    });
    expect(groupConfirmAction(menuGroup("COMPLETE"), "Алгебра")).toMatchObject({
      id: "unconfirm",
      label: "Скасувати підтвердження",
    });
  });
});
