import { describe, expect, it } from "vitest";
import { compatible, forcedConflicts } from "../dev/fixtures/analysis";
import type { AnalysisDetails } from "../api";
import { forcedPairKeys, isForcedPair, overlapOfPair } from "./forcedConflictsView";

// «Неминучий за будь-якої групи» (`forcedConflicts`, api.md §8): лише відповідність пар із DTO, нічого не обчислюється.

const details = (a: { details: AnalysisDetails | null }): AnalysisDetails => {
  if (!a.details) throw new Error("фікстура без details");
  return a.details;
};

describe("forcedPairKeys / isForcedPair", () => {
  const d = details(forcedConflicts);

  it("порожній перелік — жодної пари", () => {
    const keys = forcedPairKeys(details(compatible).forcedConflicts);
    expect(keys.size).toBe(0);
    expect(isForcedPair(keys, ["l-Р1", "l-В1"])).toBe(false);
  });

  it("усі пари блоку, незалежно від порядку id", () => {
    const keys = forcedPairKeys(d.forcedConflicts);
    expect(keys.size).toBe(3);
    expect(isForcedPair(keys, ["l-Р1", "l-В1"])).toBe(true);
    expect(isForcedPair(keys, ["l-В1", "l-Р1"])).toBe(true);
    expect(isForcedPair(keys, ["l-Р2", "l-Я1"])).toBe(true);
    expect(isForcedPair(keys, ["l-Р2", "l-В-лекція"])).toBe(true);
  });

  it("пара, якої немає в блоці (неминуча Я1 ↔ лекція В), не позначається", () => {
    expect(isForcedPair(forcedPairKeys(d.forcedConflicts), ["l-Я1", "l-В-лекція"])).toBe(false);
  });

  it("пара, що повторюється в кількох групах чи дисциплінах, рахується один раз", () => {
    const f = d.forcedConflicts[0];
    const doubled = [f, { ...f, disciplineId: "d-інша" }];
    expect(forcedPairKeys(doubled).size).toBe(3);
  });
});

describe("overlapOfPair", () => {
  const d = details(forcedConflicts);
  it("знаходить запис пари незалежно від порядку id", () => {
    const found = overlapOfPair(d.calendarOverlaps, ["l-Р1", "l-В1"]);
    expect(found?.overlapStartTime).toBe("15:00");
    expect(overlapOfPair(d.calendarOverlaps, ["l-В1", "l-Р1"])).toBe(found);
  });
  it("немає запису — undefined, нічого не вигадується", () => {
    expect(overlapOfPair(d.calendarOverlaps, ["l-Р1", "l-Я1"])).toBeUndefined();
    expect(overlapOfPair([], ["l-Р1", "l-В1"])).toBeUndefined();
  });
});
