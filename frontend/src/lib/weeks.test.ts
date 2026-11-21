import { describe, expect, it } from "vitest";
import { formatWeeks, parseWeeks } from "./weeks";

describe("parseWeeks", () => {
  it("розбирає діапазон", () => {
    expect(parseWeeks("1-14")).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
  });

  it("розбирає перелік номерів", () => {
    expect(parseWeeks("1,3,5")).toEqual([1, 3, 5]);
  });

  it("поєднує діапазон і номери, впорядковує й прибирає повтори", () => {
    expect(parseWeeks("1-5,7")).toEqual([1, 2, 3, 4, 5, 7]);
    expect(parseWeeks("7,1-3,2")).toEqual([1, 2, 3, 7]);
  });

  it("ігнорує пробіли й приймає довге тире", () => {
    expect(parseWeeks(" 1 – 3 , 5 ")).toEqual([1, 2, 3, 5]);
  });

  it("повертає null для порожнього або нерозпізнаного введення", () => {
    expect(parseWeeks("")).toBeNull();
    expect(parseWeeks("   ")).toBeNull();
    expect(parseWeeks("чис.")).toBeNull();
    expect(parseWeeks("1-")).toBeNull();
    expect(parseWeeks("1,,3")).toBeNull();
  });

  it("повертає null для перевернутого діапазону", () => {
    expect(parseWeeks("5-3")).toBeNull();
  });

  it("приймає однотижневий діапазон", () => {
    expect(parseWeeks("1-1")).toEqual([1]);
  });

  it("не перевіряє межі семестру (це робить backend), але відхиляє числа понад дві цифри", () => {
    expect(parseWeeks("0")).toEqual([0]);
    expect(parseWeeks("123")).toBeNull();
  });

  it("не приймає інші роздільники", () => {
    expect(parseWeeks("1;3")).toBeNull();
  });
});

describe("formatWeeks", () => {
  it("стисло показує діапазони й окремі тижні", () => {
    expect(formatWeeks([1, 2, 3, 5])).toBe("1–3, 5");
  });

  it("показує один тиждень і окремі тижні через кому", () => {
    expect(formatWeeks([5])).toBe("5");
    expect(formatWeeks([1, 3])).toBe("1, 3");
  });

  it("пише, що тижні не вказано, для порожнього значення", () => {
    expect(formatWeeks(null)).toBe("тижні не вказано");
    expect(formatWeeks(undefined)).toBe("тижні не вказано");
    expect(formatWeeks([])).toBe("тижні не вказано");
  });
});
