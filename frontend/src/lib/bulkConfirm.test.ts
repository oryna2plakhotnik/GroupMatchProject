import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { bulkConfirm, isBulkResultCurrent, type BulkGroup } from "./bulkConfirm";

// Масове підтвердження: послідовні виклики з ревізією з відповіді; пропуск лише 409 GROUP_INCOMPLETE.

const g = (id: string, status: BulkGroup["status"] = "UNCHECKED_MISSING_DATA"): BulkGroup => ({ id, status });
const incomplete = () => new ApiError("порожня", 409, "GROUP_INCOMPLETE");

describe("bulkConfirm", () => {
  it("підтверджує групи послідовно, беручи нову ревізію з кожної відповіді", async () => {
    const calls: [string, number][] = [];
    const confirm = vi.fn(async (id: string, rev: number) => {
      calls.push([id, rev]);
      return { revision: rev + 1 };
    });
    const r = await bulkConfirm({ groups: [g("a"), g("b"), g("c")], revision: 5, confirm });
    expect(calls).toEqual([["a", 5], ["b", 6], ["c", 7]]);
    expect(r).toMatchObject({ confirmed: ["a", "b", "c"], skipped: [], revision: 8 });
    expect(r.stoppedBy).toBeUndefined();
  });

  it("не чіпає групи, які вже підтверджені (COMPLETE)", async () => {
    const confirm = vi.fn(async (_id: string, rev: number) => ({ revision: rev }));
    const r = await bulkConfirm({ groups: [g("a", "COMPLETE"), g("b")], revision: 1, confirm });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith("b", 1);
    expect(r.confirmed).toEqual(["b"]);
  });

  it("порожній набір: жодного запиту, ревізія не змінюється", async () => {
    const confirm = vi.fn();
    const r = await bulkConfirm({ groups: [], revision: 4, confirm });
    expect(confirm).not.toHaveBeenCalled();
    expect(r).toMatchObject({ confirmed: [], skipped: [], revision: 4 });
  });

  it("409 GROUP_INCOMPLETE пропускає групу й іде далі з тією самою ревізією", async () => {
    const confirm = vi.fn(async (id: string, rev: number) => {
      if (id === "b") throw incomplete();
      return { revision: rev + 1 };
    });
    const r = await bulkConfirm({ groups: [g("a"), g("b"), g("c")], revision: 1, confirm });
    expect(confirm.mock.calls).toEqual([["a", 1], ["b", 2], ["c", 2]]);
    expect(r).toMatchObject({ confirmed: ["a", "c"], skipped: ["b"], revision: 3 });
    expect(r.stoppedBy).toBeUndefined();
  });

  it.each([
    ["мережа", new ApiError("мережа")],
    ["5xx", new ApiError("збій", 500, "INTERNAL")],
    ["412 конфлікт ревізії", new ApiError("застаріла", 412, "REVISION_CONFLICT")],
    ["інший 409", new ApiError("інше", 409, "SOMETHING_ELSE")],
    ["не ApiError", new TypeError("boom")],
  ])("зупиняє цикл на помилці: %s; успішні лишаються", async (_name, error) => {
    const confirm = vi.fn(async (id: string, rev: number) => {
      if (id === "b") throw error;
      return { revision: rev + 1 };
    });
    const r = await bulkConfirm({ groups: [g("a"), g("b"), g("c")], revision: 1, confirm });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(r.confirmed).toEqual(["a"]);
    expect(r.stoppedBy).toBe(error);
    expect(r.remaining).toEqual(["b", "c"]);
  });

  it("пропущена й зупинена групи враховуються окремо", async () => {
    const confirm = vi.fn(async (id: string, rev: number) => {
      if (id === "a") throw incomplete();
      if (id === "b") throw new ApiError("збій", 503);
      return { revision: rev };
    });
    const r = await bulkConfirm({ groups: [g("a"), g("b"), g("c")], revision: 1, confirm });
    expect(r).toMatchObject({ confirmed: [], skipped: ["a"], remaining: ["b", "c"] });
  });
});

describe("bulkConfirm: причини пропуску", () => {
  const incompleteWith = (...codes: ("NO_LESSONS" | "UNPLACED_LESSON" | "UNRESOLVED_DUPLICATE" | "UNRESOLVED_RECORD")[]) =>
    new ApiError(
      "Групу не можна підтвердити",
      409,
      "GROUP_INCOMPLETE",
      codes.map((code) => ({ path: "/confirmed", code, message: "пояснення" })),
    );

  it("збирає коди прогалин із details відповіді 409 для кожної пропущеної групи", async () => {
    const confirm = vi.fn(async (id: string, rev: number) => {
      if (id === "b") throw incompleteWith("UNPLACED_LESSON", "UNRESOLVED_DUPLICATE");
      if (id === "c") throw incompleteWith("NO_LESSONS");
      return { revision: rev };
    });
    const r = await bulkConfirm({ groups: [g("a"), g("b"), g("c")], revision: 1, confirm });
    expect(r.skippedReasons).toEqual({ b: ["UNPLACED_LESSON", "UNRESOLVED_DUPLICATE"], c: ["NO_LESSONS"] });
  });

  it("409 без details (стара відповідь) лишає групу пропущеною з порожнім переліком причин", async () => {
    const confirm = vi.fn(async () => {
      throw incomplete();
    });
    const r = await bulkConfirm({ groups: [g("a")], revision: 1, confirm });
    expect(r.skipped).toEqual(["a"]);
    expect(r.skippedReasons).toEqual({ a: [] });
  });

  it("підтверджені й зупинені групи причин не мають", async () => {
    const confirm = vi.fn(async (id: string, rev: number) => {
      if (id === "b") throw new ApiError("збій", 503);
      return { revision: rev };
    });
    const r = await bulkConfirm({ groups: [g("a"), g("b")], revision: 1, confirm });
    expect(r.skippedReasons).toEqual({});
  });
});

describe("isBulkResultCurrent", () => {
  const result = { confirmed: ["a"], skipped: ["b"], skippedReasons: {}, remaining: [], revision: 7 };

  it("підсумок актуальний, поки ревізія даних збігається з ревізією після запуску", () => {
    expect(isBulkResultCurrent(result, 7)).toBe(true);
  });

  it("після іншої зміни даних (ревізія змінилась) підсумок застарілий", () => {
    expect(isBulkResultCurrent(result, 8)).toBe(false);
  });

  it("без результату нічого показувати", () => {
    expect(isBulkResultCurrent(undefined, 7)).toBe(false);
  });
});
