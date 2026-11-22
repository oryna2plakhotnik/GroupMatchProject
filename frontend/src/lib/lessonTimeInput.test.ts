import { describe, expect, it } from "vitest";
import { comboboxKeyAction, formatTimeInput, isValidTime, nextEndState } from "./lessonTime";

// Очікування виведено зі специфікації: docs/epics/08-data-corrections.md §6.7 (24-годинний формат ГГ:ХХ, клавіатура списку, стан «кінець змінено вручну»).

describe("formatTimeInput: маска ГГ:ХХ під час введення", () => {
  it.each([
    ["", ""],
    ["0", "0"],
    ["08", "08"],
    ["083", "08:3"],
    ["0830", "08:30"],
    ["08:30", "08:30"],
    ["1500", "15:00"],
  ])("%j → %j", (raw, expected) => {
    expect(formatTimeInput(raw)).toBe(expected);
  });

  it("лишає лише цифри й не більше чотирьох", () => {
    expect(formatTimeInput("08a3b0")).toBe("08:30");
    expect(formatTimeInput("083055")).toBe("08:30");
    expect(formatTimeInput("abc")).toBe("");
  });

  it("видалення двокрапки не залишає її в значенні", () => {
    expect(formatTimeInput("08:")).toBe("08");
  });

  it("Backspace посередині значення не дає мовчки валідного іншого часу", () => {
    // «08:30» без «8» → «0:30»: за специфікацією лишаються цифри й двокрапка після другої, тобто неповне «03:0», яке блокує pattern.
    expect(formatTimeInput("0:30")).toBe("03:0");
    expect(isValidTime(formatTimeInput("0:30"))).toBe(false);
    // «15:00» без «5» → «1:00» → «10:0».
    expect(formatTimeInput("1:00")).toBe("10:0");
  });
});

describe("isValidTime: коректний 24-годинний час ГГ:ХХ", () => {
  it.each(["00:00", "08:30", "15:00", "23:59"])("%j коректний", (time) => {
    expect(isValidTime(time)).toBe(true);
  });

  it.each(["", "8:30", "08:3", "08:300", "24:00", "12:60", "08-30", "0830", "08:30 PM"])("%j некоректний", (time) => {
    expect(isValidTime(time)).toBe(false);
  });
});

describe("nextEndState: кінець і ознака «змінено вручну» після зміни початку", () => {
  it("введення початку підставляє кінець +80 хв, якщо кінець не змінювали вручну", () => {
    expect(nextEndState({ start: "10:00", currentEnd: "09:50", endTouched: false, fromPreset: false })).toEqual({
      endTime: "11:20",
      endTouched: false,
    });
  });

  it("введення початку не перезаписує кінець, змінений вручну", () => {
    expect(nextEndState({ start: "10:00", currentEnd: "12:00", endTouched: true, fromPreset: false })).toEqual({
      endTime: "12:00",
      endTouched: true,
    });
  });

  it("вибір пункту списку перезаписує кінець і скидає ознаку «змінено вручну»", () => {
    expect(nextEndState({ start: "13:30", currentEnd: "12:00", endTouched: true, fromPreset: true })).toEqual({
      endTime: "14:50",
      endTouched: false,
    });
  });

  it("після вибору пункту наступне введення початку знову перезаписує кінець", () => {
    const afterPick = nextEndState({ start: "13:30", currentEnd: "12:00", endTouched: true, fromPreset: true });
    expect(
      nextEndState({ start: "15:00", currentEnd: afterPick.endTime, endTouched: afterPick.endTouched, fromPreset: false }),
    ).toEqual({ endTime: "16:20", endTouched: false });
  });

  it("неповний початок очищає автоматично підставлений кінець", () => {
    expect(nextEndState({ start: "08:3", currentEnd: "09:50", endTouched: false, fromPreset: false })).toEqual({
      endTime: "",
      endTouched: false,
    });
  });

  it("початок, після якого кінець виходить за 23:59, очищає кінець", () => {
    expect(nextEndState({ start: "22:40", currentEnd: "09:50", endTouched: false, fromPreset: false })).toEqual({
      endTime: "",
      endTouched: false,
    });
  });
});

describe("comboboxKeyAction: клавіатура списку типових початків", () => {
  const closed = { open: false, active: 0, length: 7 };
  const open = (active: number) => ({ open: true, active, length: 7 });

  it("поки список закритий, стрілка вниз відкриває його", () => {
    expect(comboboxKeyAction({ ...closed, key: "ArrowDown" })).toEqual({ type: "open" });
  });

  it.each(["ArrowUp", "Enter", "Escape", "Tab", "a", "5"])("поки список закритий, %j нічого не робить", (key) => {
    expect(comboboxKeyAction({ ...closed, key })).toBeNull();
  });

  it("у відкритому списку стрілка вниз переходить до наступного пункту", () => {
    expect(comboboxKeyAction({ ...open(2), key: "ArrowDown" })).toEqual({ type: "move", index: 3 });
  });

  it("у відкритому списку стрілка вгору переходить до попереднього пункту", () => {
    expect(comboboxKeyAction({ ...open(2), key: "ArrowUp" })).toEqual({ type: "move", index: 1 });
  });

  it("на першому й останньому пункті підсвічування не переходить по колу", () => {
    expect(comboboxKeyAction({ ...open(0), key: "ArrowUp" })).toEqual({ type: "move", index: 0 });
    expect(comboboxKeyAction({ ...open(6), key: "ArrowDown" })).toEqual({ type: "move", index: 6 });
  });

  it("Enter підтверджує підсвічений пункт", () => {
    expect(comboboxKeyAction({ ...open(4), key: "Enter" })).toEqual({ type: "pick", index: 4 });
  });

  it("Esc закриває список", () => {
    expect(comboboxKeyAction({ ...open(4), key: "Escape" })).toEqual({ type: "close" });
  });

  it("інші клавіші у відкритому списку (зокрема Tab і цифри) не перехоплюються", () => {
    expect(comboboxKeyAction({ ...open(4), key: "Tab" })).toBeNull();
    expect(comboboxKeyAction({ ...open(4), key: "5" })).toBeNull();
  });
});
