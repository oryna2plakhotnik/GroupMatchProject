import { describe, expect, it } from "vitest";
import {
  LESSON_DURATION_MIN,
  LESSON_START_PRESETS,
  addMinutes,
  initialActiveIndex,
  nextActiveIndex,
  nextEnd,
} from "./lessonTime";

// Очікування виведено зі специфікації: docs/epics/08-data-corrections.md §6.7.

describe("типові початки пар", () => {
  it("містять сім значень зі специфікації за зростанням", () => {
    expect([...LESSON_START_PRESETS]).toEqual(["08:30", "10:00", "11:40", "13:30", "15:00", "16:30", "18:00"]);
  });

  it("стандартна тривалість пари — 80 хв", () => {
    expect(LESSON_DURATION_MIN).toBe(80);
  });
});

describe("addMinutes: кінець = початок + 80 хв", () => {
  it.each([
    ["08:30", "09:50"],
    ["10:00", "11:20"],
    ["11:40", "13:00"],
    ["13:30", "14:50"],
    ["15:00", "16:20"],
    ["16:30", "17:50"],
    ["18:00", "19:20"],
  ])("%s → %s", (start, end) => {
    expect(addMinutes(start, 80)).toBe(end);
  });

  it("підставляє кінець, якщо він рівно 23:59", () => {
    expect(addMinutes("22:39", 80)).toBe("23:59");
  });
});

describe("addMinutes: кінець не підставляється", () => {
  it("якщо початок плюс 80 хв перевищує 23:59", () => {
    expect(addMinutes("22:40", 80)).toBeNull();
    expect(addMinutes("23:59", 80)).toBeNull();
  });

  it.each(["", "abc", "24:00", "10:60"])("якщо початок %j не є коректним часом HH:MM", (start) => {
    expect(addMinutes(start, 80)).toBeNull();
  });
});

describe("nextEnd: підстановка кінця при зміні початку", () => {
  it("підставляє початок + 80 хв, якщо кінець не змінювали вручну", () => {
    expect(nextEnd({ start: "13:30", currentEnd: "09:50", endTouched: false, fromPreset: false })).toBe("14:50");
  });

  it("не перезаписує кінець, змінений вручну, при зміні початку", () => {
    expect(nextEnd({ start: "10:00", currentEnd: "12:30", endTouched: true, fromPreset: false })).toBe("12:30");
  });

  it("вибір пункту зі списку типових початків перезаписує кінець завжди", () => {
    expect(nextEnd({ start: "10:00", currentEnd: "12:30", endTouched: true, fromPreset: true })).toBe("11:20");
    expect(nextEnd({ start: "10:00", currentEnd: "12:30", endTouched: false, fromPreset: true })).toBe("11:20");
  });

  it("очищує автоматично підставлений кінець, якщо початок не є коректним часом", () => {
    expect(nextEnd({ start: "", currentEnd: "09:50", endTouched: false, fromPreset: false })).toBe("");
  });

  it("очищує автоматично підставлений кінець, якщо початок плюс 80 хв перевищує 23:59", () => {
    expect(nextEnd({ start: "22:40", currentEnd: "09:50", endTouched: false, fromPreset: false })).toBe("");
    expect(nextEnd({ start: "22:40", currentEnd: "09:50", endTouched: false, fromPreset: true })).toBe("");
  });

  it("не очищує кінець, змінений вручну, навіть якщо початок порахувати не можна", () => {
    expect(nextEnd({ start: "23:05", currentEnd: "12:30", endTouched: true, fromPreset: false })).toBe("12:30");
    expect(nextEnd({ start: "", currentEnd: "12:30", endTouched: true, fromPreset: false })).toBe("12:30");
  });
});

describe("initialActiveIndex: який пункт підсвічено під час відкриття списку", () => {
  it("підсвічує поточний початок, якщо він типовий", () => {
    expect(initialActiveIndex("10:00")).toBe(1);
    expect(initialActiveIndex("18:00")).toBe(6);
  });

  it("підсвічує перший пункт, якщо початок не типовий або порожній", () => {
    expect(initialActiveIndex("09:15")).toBe(0);
    expect(initialActiveIndex("")).toBe(0);
  });
});

describe("nextActiveIndex: клавіатура у списку", () => {
  it("стрілка вниз переходить до наступного пункту", () => {
    expect(nextActiveIndex(0, "ArrowDown", 7)).toBe(1);
  });

  it("стрілка вгору переходить до попереднього пункту", () => {
    expect(nextActiveIndex(3, "ArrowUp", 7)).toBe(2);
  });

  it("на останньому пункті стрілка вниз не переходить по колу", () => {
    expect(nextActiveIndex(6, "ArrowDown", 7)).toBe(6);
  });

  it("на першому пункті стрілка вгору не переходить по колу", () => {
    expect(nextActiveIndex(0, "ArrowUp", 7)).toBe(0);
  });
});
