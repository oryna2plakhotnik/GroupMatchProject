import { describe, expect, it } from "vitest";
import { compatible, forcedConflicts, forcedConflictsPartial } from "../dev/fixtures/analysis";
import type { AnalysisDetails } from "../api";
import { forcedConflictViews, overlapOfPair } from "./forcedConflictsView";

// «Неминучий за будь-якої групи» (`forcedConflicts`, api.md §8): лише підписи з DTO й каталогу, нічого не обчислюється.

const details = (a: { details: AnalysisDetails | null }): AnalysisDetails => {
  if (!a.details) throw new Error("фікстура без details");
  return a.details;
};

describe("forcedConflictViews", () => {
  it("порожній перелік — порожній вигляд", () => {
    expect(forcedConflictViews(details(compatible))).toEqual([]);
  });

  it("дисципліна блоку з назвою, групи — у порядку DTO", () => {
    const [view] = forcedConflictViews(details(forcedConflicts));
    expect(view.disciplineId).toBe("d-Р");
    expect(view.disciplineName).toBe("Дисципліна Р");
    expect(view.groups.map((g) => g.groupName)).toEqual(["Р1", "Р2"]);
  });

  it("для кожної групи — підписи «іншого» заняття пари (не власної дисципліни), у порядку DTO", () => {
    const [view] = forcedConflictViews(details(forcedConflicts));
    expect(view.groups[0].withLessons).toEqual(["Дисципліна В (В1)"]);
    expect(view.groups[1].withLessons).toEqual(["Дисципліна Я (Я1)", "Дисципліна В (лекція)"]);
  });

  it("не залежить від порядку id у парі", () => {
    const d = details(forcedConflicts);
    const flipped: AnalysisDetails = {
      ...d,
      forcedConflicts: d.forcedConflicts.map((f) => ({
        ...f,
        groups: f.groups.map((g) => ({ ...g, overlapLessonIds: g.overlapLessonIds.map(([a, b]) => [b, a] as [string, string]) })),
      })),
    };
    expect(forcedConflictViews(flipped)).toEqual(forcedConflictViews(d));
  });

  it("однакові підписи не дублюються", () => {
    const d = details(forcedConflicts);
    const duplicated: AnalysisDetails = {
      ...d,
      forcedConflicts: d.forcedConflicts.map((f) => ({
        ...f,
        groups: f.groups.map((g) => ({ ...g, overlapLessonIds: [...g.overlapLessonIds, ...g.overlapLessonIds] })),
      })),
    };
    expect(forcedConflictViews(duplicated)).toEqual(forcedConflictViews(d));
  });

  it("невідоме заняття чи дисципліна — нейтральний підпис, без винятку", () => {
    const d = details(forcedConflicts);
    const broken: AnalysisDetails = {
      ...d,
      forcedConflicts: [{ ...d.forcedConflicts[0], disciplineId: "d-немає", groups: [{ groupId: "g-немає", overlapLessonIds: [["l-немає-1", "l-немає-2"]] }] }],
    };
    const [view] = forcedConflictViews(broken);
    expect(view.disciplineName).toBe("невідома дисципліна");
    expect(view.groups[0].groupName).toBe("невідома група");
    expect(view.groups[0].withLessons).toEqual(["невідоме заняття"]);
  });

  it("PARTIAL-варіант дає той самий вигляд: межі доведення лишаються для звіту", () => {
    expect(forcedConflictViews(details(forcedConflictsPartial))).toEqual(forcedConflictViews(details(forcedConflicts)));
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
