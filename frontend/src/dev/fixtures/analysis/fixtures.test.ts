import { describe, expect, it } from "vitest";
import type { AnalysisDTO, CalendarOverlapDTO } from "../../../api";
import * as f from ".";

// Інваріанти `docs/architecture/api.md` §8, які `satisfies` не ловить (рев'ю PR #166).

const completedFixtures: [string, AnalysisDTO][] = [
  ["compatible", f.compatible],
  ["noSolution", f.noSolution],
  ["partial", f.partial],
  ["nonOverlappingWeeks", f.nonOverlappingWeeks],
];

const overlapsOf = (a: AnalysisDTO): CalendarOverlapDTO[] => a.details?.calendarOverlaps ?? [];

describe.each(completedFixtures)("%s: CalendarOverlapDTO", (_, a) => {
  it("lessonIds різні, впорядковані й не дублюються; обидва заняття є в каталозі", () => {
    const ids = new Set(a.details?.catalog.lessons.map((l) => l.id));
    const seen = new Set<string>();
    for (const o of overlapsOf(a)) {
      const [x, y] = o.lessonIds;
      expect(x < y).toBe(true);
      expect(ids.has(x) && ids.has(y)).toBe(true);
      expect(seen.has(o.lessonIds.join("|"))).toBe(false);
      seen.add(o.lessonIds.join("|"));
    }
  });

  it("CROSS_DISCIPLINE має jointGroupIds = []", () => {
    for (const o of overlapsOf(a).filter((x) => x.kind === "CROSS_DISCIPLINE")) expect(o.jointGroupIds).toEqual([]);
  });

  it("ALTERNATIVE_GROUPS має jointGroupIds = [], isInevitable = null, proofScope = null", () => {
    for (const o of overlapsOf(a).filter((x) => x.kind === "ALTERNATIVE_GROUPS")) {
      expect(o).toMatchObject({ jointGroupIds: [], isInevitable: null, proofScope: null });
    }
  });

  it("calendarOverlaps повний: кожна геометрично перетинна пара PLACEABLE-занять є в переліку", () => {
    const lessons = (a.details?.catalog.lessons ?? []).filter((l) => l.calendarPlacement.status === "PLACEABLE");
    const listed = new Set(overlapsOf(a).map((o) => [...o.lessonIds].sort().join("|")));
    const toMin = (t: string | null) => Number(t?.slice(0, 2)) * 60 + Number(t?.slice(3, 5));
    for (let i = 0; i < lessons.length; i++) {
      for (let j = i + 1; j < lessons.length; j++) {
        const [p, q] = [lessons[i], lessons[j]];
        const sharedWeek = (p.weeks ?? []).some((w) => q.weeks?.includes(w));
        const timeOverlap = toMin(p.startTime) < toMin(q.endTime) && toMin(q.startTime) < toMin(p.endTime);
        if (p.day === q.day && timeOverlap && sharedWeek) {
          expect(listed.has([p.id, q.id].sort().join("|"))).toBe(true);
        }
      }
    }
  });
});

describe("PARTIAL", () => {
  it("isInevitable = true не встановлюється, proofScope ≠ FULL_PLAN (перетини й конфлікти пакетів)", () => {
    const details = f.partial.details;
    const all = [...overlapsOf(f.partial), ...(details?.linkedPackages.flatMap((p) => p.remainingConflicts) ?? [])];
    for (const o of all) {
      expect(o.isInevitable).not.toBe(true);
      expect(o.proofScope).not.toBe("FULL_PLAN");
    }
  });

  it("містить false і null для isInevitable, UNCHECKED-групу й невраховану дисципліну", () => {
    const values = overlapsOf(f.partial).map((o) => o.isInevitable);
    expect(values).toContain(false);
    expect(values).toContain(null);
    expect(f.partial.details?.groupCategories.some((g) => g.compatibility === "UNCHECKED")).toBe(true);
    expect(f.partial.details?.scope.unaccountedDisciplineIds.length).toBeGreaterThan(0);
  });

  it("орієнтири запису мають proofScope = VERIFIED_SUBSET", () => {
    const guide = f.partial.details?.registrationGuide ?? [];
    expect(guide.length).toBeGreaterThan(0);
    for (const h of guide) expect(h.proofScope).toBe("VERIFIED_SUBSET");
  });

  it("неврахована дисципліна зіставлена не підтвердженою (NEEDS_MATCHING_CONFIRMATION, dataComplete = false)", () => {
    const d = f.partial.details?.catalog.disciplines.find((x) => x.id === "d-В");
    expect(d).toMatchObject({ status: "NEEDS_MATCHING_CONFIRMATION", dataComplete: false });
  });
});

describe("узгодженість замін і попереджень", () => {
  it("SINGLE_REPLACEMENTS_NOT_COMPOSABLE є лише за SINGLE щонайменше у двох різних дисциплінах", () => {
    for (const [, a] of completedFixtures) {
      const singles = new Set(
        a.details?.groupCategories.filter((g) => g.replacementType === "SINGLE").map((g) => g.disciplineId),
      );
      const warned = a.details?.warnings.some((w) => w.code === "SINGLE_REPLACEMENTS_NOT_COMPOSABLE");
      expect(warned).toBe(singles.size >= 2);
    }
  });

  it("SINGLE: singleReplacement.toGroupId = groupId і packageIds = []; LINKED: packageIds непорожній", () => {
    for (const [, a] of completedFixtures) {
      for (const g of a.details?.groupCategories ?? []) {
        if (g.replacementType === "SINGLE") {
          expect(g.singleReplacement?.toGroupId).toBe(g.groupId);
          expect(g.packageIds).toEqual([]);
        }
        if (g.replacementType === "LINKED") {
          expect(g.singleReplacement).toBeNull();
          expect(g.packageIds.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("без рішення: усі групи NOT_FEASIBLE мають категорію дисципліни NO_CONFLICT_FREE_GROUP лише коли допустимих груп 0", () => {
    const d = f.noSolution.details;
    for (const da of d?.disciplineAnalysis ?? []) {
      if (da.category === "NO_CONFLICT_FREE_GROUP") expect(da.admissibleGroupCount).toBe(0);
    }
  });
});

describe("стани без details (api.md §8)", () => {
  it("TIMED_OUT: details, calculatedAt = null, classificationComplete = false, NO_COMPATIBLE_SOLUTION не встановлено", () => {
    for (const a of [f.timedOut, f.timedOutSetFound]) {
      expect(a).toMatchObject({ details: null, calculatedAt: null, classificationComplete: false });
      expect(a.outcome).not.toBe("NO_COMPATIBLE_SOLUTION");
    }
  });

  it("FAILED має error, RUNNING і NOT_CALCULATED — UNDETERMINED без details", () => {
    for (const a of [f.failedInternal, f.failedInterrupted]) expect(a.error).not.toBeNull();
    for (const a of [f.running, f.notCalculated]) {
      expect(a).toMatchObject({ details: null, calculatedAt: null, outcome: "UNDETERMINED", classificationComplete: false });
    }
  });
});
