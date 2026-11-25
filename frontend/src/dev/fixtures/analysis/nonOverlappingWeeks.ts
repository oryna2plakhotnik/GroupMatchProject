// МОК для розробки — не результат аналізу. Непересічні тижні (D5): однаковий день і час, але різні тижні —
// накладки немає, тому `calendarOverlaps` порожній.
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson } from "./builders";

const disciplines = [discipline("d-А", "Дисципліна А"), discipline("d-Б", "Дисципліна Б")];
const groups = [group("g-А1", "d-А", "А1", ["l-А1"]), group("g-Б1", "d-Б", "Б1", ["l-Б1"])];
const lessons = [
  lesson({ id: "l-А1", disciplineId: "d-А", groupIds: ["g-А1"], weeks: [1, 3, 5, 7, 9, 11, 13] }),
  lesson({ id: "l-Б1", disciplineId: "d-Б", groupIds: ["g-Б1"], weeks: [2, 4, 6, 8, 10, 12, 14] }),
];

export const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };

export const nonOverlappingWeeks = completed(
  "mock-weeks",
  { coverage: "FULL", outcome: "COMPATIBLE_SELECTION_FOUND" },
  {
    scope: {
      includedDisciplineIds: ["d-А", "d-Б"],
      includedGroupIds: ["g-А1", "g-Б1"],
      unaccountedDisciplineIds: [],
      uncheckedGroupIds: [],
    },
    disciplineAnalysis: ["А", "Б"].map((l) => ({
      disciplineId: `d-${l}`,
      classificationMode: "GLOBAL" as const,
      category: "ONLY_COMPATIBLE" as const,
      qualification: null,
      foundGroupCount: 1,
      admissibleGroupCount: 1,
      explanation: `Умовне пояснення: єдина група ${l}1 сумісна; заняття в різні тижні не перетинаються.`,
    })),
    groupCategories: [
      { groupId: "g-А1", disciplineId: "d-А", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
    ],
    linkedPackages: [],
    catalog,
    calendarOverlaps: [],
    registrationGuide: [],
    warnings: [],
  },
) satisfies AnalysisDTO;
