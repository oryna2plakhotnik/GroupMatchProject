import { describe, expect, it } from "vitest";
import { disciplineProgress, groupProgress, lessonsCountLabel } from "./groupSummary";

// Підсумки для /check: «k з n перевірено» (групи) і «N з M повні» (дисципліни). Лічильники лише переказують серверні
// значення (`GroupDTO.status`, `DisciplineDTO.dataComplete`): правил повноти тут немає (INV-01).

describe("groupProgress", () => {
  it("перевіреною вважається група зі статусом COMPLETE", () => {
    const groups = [{ status: "COMPLETE" }, { status: "UNCHECKED_MISSING_DATA" }, { status: "COMPLETE" }];
    expect(groupProgress(groups)).toEqual({ verified: 2, total: 3 });
  });

  it("неперевірена група не вважається перевіреною й не вважається несумісною: вона лише неперевірена", () => {
    expect(groupProgress([{ status: "UNCHECKED_MISSING_DATA" }])).toEqual({ verified: 0, total: 1 });
  });

  it("невідомий статус не рахується перевіреним", () => {
    expect(groupProgress([{ status: "INCOMPLETE" }, { status: "COMPLETE" }])).toEqual({ verified: 1, total: 2 });
  });

  it("порожній перелік дає нулі", () => {
    expect(groupProgress([])).toEqual({ verified: 0, total: 0 });
  });
});

describe("disciplineProgress", () => {
  it("рахує дисципліни з повними даними", () => {
    const disciplines = [{ dataComplete: true }, { dataComplete: false }, { dataComplete: true }];
    expect(disciplineProgress(disciplines)).toEqual({ complete: 2, total: 3 });
  });

  it("не рахує «підтверджену» дисципліну з неповними групами повною: рахується лише dataComplete", () => {
    expect(disciplineProgress([{ dataComplete: false }])).toEqual({ complete: 0, total: 1 });
  });

  it("порожній перелік дає нулі", () => {
    expect(disciplineProgress([])).toEqual({ complete: 0, total: 0 });
  });
});

describe("lessonsCountLabel", () => {
  it.each([
    [1, "1 заняття"],
    [2, "2 заняття"],
    [3, "3 заняття"],
    [4, "4 заняття"],
    [5, "5 занять"],
    [10, "10 занять"],
    [11, "11 занять"],
    [12, "12 занять"],
    [14, "14 занять"],
    [21, "21 заняття"],
    [22, "22 заняття"],
    [25, "25 занять"],
    [111, "111 занять"],
  ])("%i → «%s»", (n, label) => {
    expect(lessonsCountLabel(n)).toBe(label);
  });

  it("нуль — «0 занять»", () => {
    expect(lessonsCountLabel(0)).toBe("0 занять");
  });
});
