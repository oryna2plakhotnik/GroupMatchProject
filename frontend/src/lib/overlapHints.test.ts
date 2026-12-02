import { describe, expect, it } from "vitest";
import type { GroupAnalysis } from "../api";
import { discipline, group, lesson } from "../dev/fixtures/analysis/builders";
import { avoidanceHints } from "./overlapHints";

// Дисципліна А: групи 1 (перетин), 2 і 3. Дисципліна Б: єдина група 1 і спільна лекція.
const disciplines = [discipline("dA", "Дисципліна А"), discipline("dB", "Дисципліна Б")];
const lessons = [
  lesson({ id: "a1", disciplineId: "dA", groupIds: ["gA1"] }),
  lesson({ id: "a2", disciplineId: "dA", groupIds: ["gA2"] }),
  lesson({ id: "a3", disciplineId: "dA", groupIds: ["gA3"] }),
  lesson({ id: "b1", disciplineId: "dB", groupIds: ["gB1"] }),
  lesson({ id: "bLec", disciplineId: "dB", groupIds: ["gB1"], type: "LECTURE" }),
];
const groups = [
  group("gA1", "dA", "1", ["a1"]),
  group("gA2", "dA", "2", ["a2"]),
  group("gA3", "dA", "3", ["a3"]),
  group("gB1", "dB", "1", ["b1", "bLec"]),
];
const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };
const analysis = (compat: Record<string, GroupAnalysis["compatibility"]>): GroupAnalysis[] =>
  groups.map((g) => ({
    groupId: g.id,
    disciplineId: g.disciplineId,
    compatibility: compat[g.id] ?? "FEASIBLE",
    replacementType: null,
    singleReplacement: null,
    packageIds: [],
  }));

describe("avoidanceHints", () => {
  it("кілька груп без цього заняття — усі перелічені (групи 2 і 3, коли перетин у групи 1)", () => {
    expect(avoidanceHints(["a1", "b1"], catalog, analysis({}))).toEqual([{ disciplineName: "Дисципліна А", groupNames: ["Гр. 2", "Гр. 3"] }]);
  });

  it("групи, які сервер не позначив допустимими, не пропонуються", () => {
    const hints = avoidanceHints(["a1", "b1"], catalog, analysis({ gA2: "NOT_FEASIBLE", gA3: "UNCHECKED" }));
    expect(hints).toEqual([]);
    expect(avoidanceHints(["a1", "b1"], catalog, analysis({ gA2: "NOT_FEASIBLE" }))).toEqual([
      { disciplineName: "Дисципліна А", groupNames: ["Гр. 3"] },
    ]);
  });

  it("заняття без альтернативної групи (єдина група дисципліни) підказки не дає", () => {
    expect(avoidanceHints(["a1", "b1"], catalog, analysis({})).map((h) => h.disciplineName)).toEqual(["Дисципліна А"]);
  });

  it("спільну лекцію вибором групи не уникнути: для неї підказки немає, для іншої сторони — є", () => {
    expect(avoidanceHints(["bLec", "a1"], catalog, analysis({}))).toEqual([{ disciplineName: "Дисципліна А", groupNames: ["Гр. 2", "Гр. 3"] }]);
    expect(avoidanceHints(["bLec", "b1"], catalog, analysis({}))).toEqual([]);
  });

  it("обидві сторони мають альтернативи — два варіанти, по одному на дисципліну", () => {
    const both = { ...catalog, groups: [...groups, group("gB2", "dB", "2", ["b2"])], lessons: [...lessons, lesson({ id: "b2", disciplineId: "dB", groupIds: ["gB2"] })] };
    const compat: GroupAnalysis[] = [...analysis({}), { groupId: "gB2", disciplineId: "dB", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] }];
    const hints = avoidanceHints(["a1", "b1"], both, compat);
    expect(hints.map((h) => h.disciplineName)).toEqual(["Дисципліна А", "Дисципліна Б"]);
  });

  it("внутрішня накладка (обидва заняття в одній групі): дисципліна й групи не дублюються", () => {
    const withSecond = { ...catalog, lessons: [...lessons, lesson({ id: "a1b", disciplineId: "dA", groupIds: ["gA1"] })] };
    expect(avoidanceHints(["a1", "a1b"], withSecond, analysis({}))).toEqual([{ disciplineName: "Дисципліна А", groupNames: ["Гр. 2", "Гр. 3"] }]);
  });

  it("назва групи, що не є числом, показується як є", () => {
    const named = { ...catalog, groups: groups.map((g) => (g.id === "gA2" ? { ...g, name: "Б2" } : g)) };
    expect(avoidanceHints(["a1", "b1"], named, analysis({}))[0].groupNames).toEqual(["Б2", "Гр. 3"]);
  });
});
