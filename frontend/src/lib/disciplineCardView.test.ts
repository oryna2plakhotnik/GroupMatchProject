import { describe, expect, it } from "vitest";
import { compatible, noSolution, partial } from "../dev/fixtures/analysis";
import type { AnalysisDTO } from "../api";
import { buildDisciplineCardView } from "./disciplineCardView";

const cardOf = (a: AnalysisDTO, disciplineId: string) => {
  const d = a.details!;
  return buildDisciplineCardView({
    analysis: d.disciplineAnalysis.find((x) => x.disciplineId === disciplineId)!,
    groups: d.groupCategories.filter((g) => g.disciplineId === disciplineId),
    catalog: d.catalog,
    overlaps: d.calendarOverlaps,
    overviewComplete: d.overlapOverviewComplete,
  });
};

describe("мітка ONLY_VERIFIED_OPTION (умова Т2, рев'ю PR #201)", () => {
  it("за часткових даних — «Єдина серед перевірених», а не безумовна «Єдина сумісна»; без суфікса П-1", () => {
    const only = partial.details!.disciplineAnalysis.filter((d) => d.qualification === "ONLY_VERIFIED_OPTION");
    expect(only.length).toBeGreaterThan(0);
    for (const d of only) {
      const label = cardOf(partial, d.disciplineId).chip?.label ?? "";
      expect(label).toContain("Єдина серед перевірених");
      expect(label).not.toBe("Єдина сумісна");
      expect(label).not.toContain("П-1");
    }
  });

  it("за повних даних ONLY_COMPATIBLE лишається «Єдина сумісна»", () => {
    expect(cardOf(compatible, "d-Д").chip?.label).toBe("Єдина сумісна");
  });
});

describe("buildDisciplineCardView", () => {
  it("єдина сумісна група: зелена мітка, підпис «тип · кількість груп», один рядок «без перетину»", () => {
    const v = cardOf(compatible, "d-Д");
    expect(v.chip).toMatchObject({ label: "Єдина сумісна", tone: "ok" });
    expect(v.subtitle).toMatch(/· 1 група$/);
    expect(v.rows).toHaveLength(1);
    expect(v.rows[0]).toMatchObject({ title: "Д1", status: "без перетину", tone: "ok", conflictWith: [] });
  });

  it("різні категорії мають різні кольори міток", () => {
    const tones = ["d-А", "d-Г", "d-Д"].map((id) => cardOf(compatible, id).chip?.tone);
    expect(new Set(tones).size).toBe(3);
  });

  it("лекція — окремий рядок «Лекція · день час» перед групами, зі станом «без перетину» (не «вільно» і не «спільна»)", () => {
    const v = cardOf(compatible, "d-Г");
    expect(v.rows[0]).toMatchObject({ title: "Лекція", time: "Чт 13:00", status: "без перетину", tone: "plain" });
    expect(v.rows[1].status).toBe("без перетину");
    expect(v.rows.some((r) => r.status === "вільно")).toBe(false); // даних про вільні місця немає (AGENTS.md §1)
    expect(v.rows[1].time).toBe("Пт 10:00");
    expect(v.rows.some((r) => r.status === "спільна")).toBe(false);
    expect(v.subtitle).toContain("2 групи");
  });

  it("підпис не містить меж висновку (їх показує загальний статус сторінки)", () => {
    for (const a of [compatible, noSolution]) {
      for (const d of a.details!.disciplineAnalysis) {
        const s = cardOf(a, d.disciplineId).subtitle;
        expect(s).not.toMatch(/П-1|перевірена частина/);
      }
    }
  });

  it("перетин: статус «перетин» без назви в мітці, назви дисциплін — окремим полем", () => {
    const rows = noSolution.details!.disciplineAnalysis.flatMap((d) => cardOf(noSolution, d.disciplineId).rows);
    const conflicts = rows.filter((r) => r.status === "перетин");
    expect(conflicts.length).toBeGreaterThan(0);
    expect(conflicts.some((r) => r.conflictWith.length > 0)).toBe(true);
    for (const r of rows) expect(r.status).not.toMatch(/ з /);
  });

  it("перетин позначає, з чим саме: «Дисципліна (лекція)» або «Дисципліна (гр. 1)»; кілька — через кому", () => {
    const d = compatible.details!;
    const lectureId = "l-Г-лекція";
    const catalog = {
      ...d.catalog,
      groups: d.catalog.groups.map((g) => (g.id === "g-Д1" ? { ...g, name: "1" } : g)),
    };
    const overlap = (a: string, b: string) => ({ ...d.calendarOverlaps[0], kind: "CROSS_DISCIPLINE" as const, lessonIds: [a, b] as [string, string] });
    const v = buildDisciplineCardView({
      analysis: d.disciplineAnalysis.find((x) => x.disciplineId === "d-А")!,
      groups: d.groupCategories.filter((g) => g.disciplineId === "d-А"),
      catalog,
      overlaps: [overlap("l-А1", lectureId), overlap("l-А1", "l-Д1")],
      overviewComplete: true,
    });
    expect(v.rows.find((r) => r.key.endsWith("l-А1"))!.conflictWith).toEqual([
      "Дисципліна Г (лекція)",
      "Дисципліна Д (гр.\u00A01)",
    ]);
  });

  it("кілька занять групи — окремі рядки з тією самою назвою групи", () => {
    const d = compatible.details!;
    const catalog = {
      ...d.catalog,
      lessons: [
        ...d.catalog.lessons,
        { ...d.catalog.lessons.find((l) => l.id === "l-Д1")!, id: "l-Д1-b", day: 3, startTime: "10:00", endTime: "11:20" },
      ],
    };
    const v = buildDisciplineCardView({
      analysis: d.disciplineAnalysis.find((x) => x.disciplineId === "d-Д")!,
      groups: d.groupCategories.filter((g) => g.disciplineId === "d-Д"),
      catalog,
      overlaps: [],
      overviewComplete: true,
    });
    expect(v.rows.map((r) => `${r.title} · ${r.time}`)).toEqual(["Д1 · Пн 13:00", "Д1 · Ср 10:00"]);
  });

  it("неповний огляд перетинів або неперевірена група: «без перетину» не виставляється", () => {
    const d = compatible.details!;
    const args = {
      analysis: d.disciplineAnalysis.find((x) => x.disciplineId === "d-Д")!,
      groups: d.groupCategories.filter((g) => g.disciplineId === "d-Д"),
      catalog: d.catalog,
      overlaps: [],
    };
    expect(buildDisciplineCardView({ ...args, overviewComplete: false }).rows[0].status).toBe("не перевірено");
    const unchecked = args.groups.map((g) => ({ ...g, compatibility: "UNCHECKED" as const }));
    expect(buildDisciplineCardView({ ...args, groups: unchecked, overviewComplete: true }).rows[0].status).toBe("не перевірено");
  });
});
