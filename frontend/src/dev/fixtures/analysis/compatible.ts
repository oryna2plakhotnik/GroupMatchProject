// МОК для розробки — не результат аналізу. COMPLETED, FULL, сумісний вибір знайдено (за мотивами D1, D2.1).
// Є: LINKED-пакет на 3 дисципліни (А, Б, В), SINGLE-заміна (Г), єдина сумісна група (Д), спільна лекція Г,
// перетин ALTERNATIVE_GROUPS (практичні Г1 і Г2) та CROSS_DISCIPLINE, якого можна уникнути.
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson, overlap } from "./builders";

const disciplines = ["А", "Б", "В", "Г", "Д", "Е"].map((l) => discipline(`d-${l}`, `Дисципліна ${l}`));

const groups = [
  group("g-А1", "d-А", "А1", ["l-А1"]),
  group("g-А2", "d-А", "А2", ["l-А2"]),
  group("g-Б1", "d-Б", "Б1", ["l-Б1"]),
  group("g-Б2", "d-Б", "Б2", ["l-Б2"]),
  group("g-В1", "d-В", "В1", ["l-В1"]),
  group("g-В2", "d-В", "В2", ["l-В2"]),
  group("g-Г1", "d-Г", "Г1", ["l-Г-лекція", "l-Г1"]),
  group("g-Г2", "d-Г", "Г2", ["l-Г-лекція", "l-Г2"]),
  group("g-Д1", "d-Д", "Д1", ["l-Д1"]),
  group("g-Е1", "d-Е", "Е1", ["l-Е1"]),
  group("g-Е2", "d-Е", "Е2", ["l-Е2"]),
];

const lessons = [
  lesson({ id: "l-А1", disciplineId: "d-А", groupIds: ["g-А1"], day: 1, startTime: "08:30", endTime: "09:50" }),
  lesson({ id: "l-А2", disciplineId: "d-А", groupIds: ["g-А2"], day: 2, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Б1", disciplineId: "d-Б", groupIds: ["g-Б1"], day: 2, startTime: "10:30", endTime: "11:50" }),
  lesson({ id: "l-Б2", disciplineId: "d-Б", groupIds: ["g-Б2"], day: 3, startTime: "08:30", endTime: "09:50" }),
  lesson({ id: "l-В1", disciplineId: "d-В", groupIds: ["g-В1"], day: 3, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-В2", disciplineId: "d-В", groupIds: ["g-В2"], day: 4, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Г-лекція", disciplineId: "d-Г", groupIds: ["g-Г1", "g-Г2"], type: "LECTURE", day: 4, startTime: "13:00", endTime: "14:20" }),
  lesson({ id: "l-Г1", disciplineId: "d-Г", groupIds: ["g-Г1"], day: 5, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Г2", disciplineId: "d-Г", groupIds: ["g-Г2"], day: 5, startTime: "10:30", endTime: "11:50" }),
  lesson({ id: "l-Д1", disciplineId: "d-Д", groupIds: ["g-Д1"], day: 1, startTime: "13:00", endTime: "14:20" }),
  lesson({ id: "l-Е1", disciplineId: "d-Е", groupIds: ["g-Е1"], day: 1, startTime: "15:00", endTime: "16:20" }),
  lesson({ id: "l-Е2", disciplineId: "d-Е", groupIds: ["g-Е2"], day: 2, startTime: "15:00", endTime: "16:20" }),
];

export const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };

export const compatible = completed(
  "mock-compatible",
  { coverage: "FULL", outcome: "COMPATIBLE_SELECTION_FOUND" },
  {
    scope: {
      includedDisciplineIds: disciplines.map((d) => d.id),
      includedGroupIds: groups.map((g) => g.id),
      unaccountedDisciplineIds: [],
      uncheckedGroupIds: [],
    },
    disciplineAnalysis: [
      ...["А", "Б", "В"].map((l) => ({
        disciplineId: `d-${l}`,
        classificationMode: "GLOBAL" as const,
        category: "LINKED" as const,
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: `Умовне пояснення: група ${l}2 допустима лише разом зі змінами в інших дисциплінах пакета.`,
      })),
      {
        disciplineId: "d-Г",
        classificationMode: "GLOBAL",
        category: "INDEPENDENT",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: "Умовне пояснення: групу можна змінити окремо за явно зазначених умов.",
      },
      {
        disciplineId: "d-Е",
        classificationMode: "GLOBAL",
        category: "INDEPENDENT",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: "Умовне пояснення: групу можна змінити окремо за явно зазначених умов.",
      },
      {
        disciplineId: "d-Д",
        classificationMode: "GLOBAL",
        category: "ONLY_COMPATIBLE",
        qualification: null,
        foundGroupCount: 1,
        admissibleGroupCount: 1,
        explanation: "Умовне пояснення: єдина група дисципліни входить до сумісного набору.",
      },
    ],
    groupCategories: [
      { groupId: "g-А1", disciplineId: "d-А", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-А2", disciplineId: "d-А", compatibility: "FEASIBLE", replacementType: "LINKED", singleReplacement: null, packageIds: ["p-1"] },
      { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-Б2", disciplineId: "d-Б", compatibility: "FEASIBLE", replacementType: "LINKED", singleReplacement: null, packageIds: ["p-1"] },
      { groupId: "g-В1", disciplineId: "d-В", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-В2", disciplineId: "d-В", compatibility: "FEASIBLE", replacementType: "LINKED", singleReplacement: null, packageIds: ["p-1"] },
      { groupId: "g-Г1", disciplineId: "d-Г", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      {
        groupId: "g-Г2",
        disciplineId: "d-Г",
        compatibility: "FEASIBLE",
        replacementType: "SINGLE",
        singleReplacement: {
          fromGroupId: "g-Г1",
          toGroupId: "g-Г2",
          mode: "GLOBAL",
          conditions: [
            { disciplineId: "d-А", groupId: "g-А1" },
            { disciplineId: "d-Б", groupId: "g-Б1" },
            { disciplineId: "d-В", groupId: "g-В1" },
            { disciplineId: "d-Д", groupId: "g-Д1" },
            { disciplineId: "d-Е", groupId: "g-Е1" },
          ],
          proofScope: "FULL_PLAN",
          explanation: "Умовне пояснення: заміна Г1 → Г2 доведена за групами А1, Б1, В1, Д1, Е1.",
        },
        packageIds: [],
      },
      { groupId: "g-Д1", disciplineId: "d-Д", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-Е1", disciplineId: "d-Е", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      {
        groupId: "g-Е2",
        disciplineId: "d-Е",
        compatibility: "FEASIBLE",
        replacementType: "SINGLE",
        singleReplacement: {
          fromGroupId: "g-Е1",
          toGroupId: "g-Е2",
          mode: "GLOBAL",
          conditions: [
            { disciplineId: "d-А", groupId: "g-А1" },
            { disciplineId: "d-Б", groupId: "g-Б1" },
            { disciplineId: "d-В", groupId: "g-В1" },
            { disciplineId: "d-Г", groupId: "g-Г1" },
            { disciplineId: "d-Д", groupId: "g-Д1" },
          ],
          proofScope: "FULL_PLAN",
          explanation: "Умовне пояснення: заміна Е1 → Е2 доведена за групами А1, Б1, В1, Г1, Д1.",
        },
        packageIds: [],
      },
    ],
    linkedPackages: [
      {
        id: "p-1",
        targetDisciplineId: "d-А",
        targetGroupId: "g-А2",
        mode: "GLOBAL",
        proofScope: "FULL_PLAN",
        changes: [
          { disciplineId: "d-А", fromGroupId: "g-А1", toGroupId: "g-А2" },
          { disciplineId: "d-Б", fromGroupId: "g-Б1", toGroupId: "g-Б2" },
          { disciplineId: "d-В", fromGroupId: "g-В1", toGroupId: "g-В2" },
        ],
        conditions: [
          { disciplineId: "d-Г", groupId: "g-Г1" },
          { disciplineId: "d-Д", groupId: "g-Д1" },
          { disciplineId: "d-Е", groupId: "g-Е1" },
        ],
        remainingConflicts: [],
        isExample: true,
        explanation: "Умовне пояснення: пакет із трьох дисциплін перевірено цілком.",
      },
    ],
    catalog,
    calendarOverlaps: [
      overlap(["l-Г1", "l-Г2"], "ALTERNATIVE_GROUPS", { day: 5, overlapStartTime: "10:30", overlapEndTime: "11:20", isInevitable: null, proofScope: null }),
      overlap(["l-А2", "l-Б1"], "CROSS_DISCIPLINE", { day: 2, overlapStartTime: "10:30", overlapEndTime: "11:20", isInevitable: false, proofScope: "FULL_PLAN" }),
    ],
    registrationGuide: [],
    warnings: [
      {
        code: "SINGLE_REPLACEMENTS_NOT_COMPOSABLE",
        disciplineIds: ["d-Г", "d-Е"],
        message: "Окремі заміни різних дисциплін не обов’язково сумісні між собою.",
      },
    ],
  },
) satisfies AnalysisDTO;
