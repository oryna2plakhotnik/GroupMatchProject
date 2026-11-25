// МОК для розробки — не результат аналізу. COMPLETED, FULL, сумісного рішення немає (за мотивами D3.1, D3.2).
// Режим LOCAL (П-1): NOT_FEASIBLE для А1 і Б1, NO_CONFLICT_FREE_GROUP для А і Б; пакет із remainingConflicts;
// перетини лекцій А1/Б1 (isInevitable = true), А1/В1 (false) та Б1/Г2 (null).
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson, overlap } from "./builders";

const disciplines = ["А", "Б", "В", "Г"].map((l) => discipline(`d-${l}`, `Дисципліна ${l}`));

const groups = [
  group("g-А1", "d-А", "А1", ["l-А1-лекція"]),
  group("g-Б1", "d-Б", "Б1", ["l-Б1-лекція"]),
  group("g-В1", "d-В", "В1", ["l-В1"]),
  group("g-В2", "d-В", "В2", ["l-В2"]),
  group("g-Г1", "d-Г", "Г1", ["l-Г1"]),
  group("g-Г2", "d-Г", "Г2", ["l-Г2"]),
];

const lessons = [
  lesson({ id: "l-А1-лекція", disciplineId: "d-А", groupIds: ["g-А1"], type: "LECTURE", day: 1, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Б1-лекція", disciplineId: "d-Б", groupIds: ["g-Б1"], type: "LECTURE", day: 1, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-В1", disciplineId: "d-В", groupIds: ["g-В1"], day: 1, startTime: "10:30", endTime: "11:50" }),
  lesson({ id: "l-В2", disciplineId: "d-В", groupIds: ["g-В2"], day: 3, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Г1", disciplineId: "d-Г", groupIds: ["g-Г1"], day: 2, startTime: "13:00", endTime: "14:20" }),
  lesson({ id: "l-Г2", disciplineId: "d-Г", groupIds: ["g-Г2"], day: 1, startTime: "11:00", endTime: "12:20" }),
];

export const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };

export const noSolution = completed(
  "mock-no-solution",
  { coverage: "FULL", outcome: "NO_COMPATIBLE_SOLUTION" },
  {
    scope: {
      includedDisciplineIds: disciplines.map((d) => d.id),
      includedGroupIds: groups.map((g) => g.id),
      unaccountedDisciplineIds: [],
      uncheckedGroupIds: [],
    },
    disciplineAnalysis: [
      ...["А", "Б"].map((l) => ({
        disciplineId: `d-${l}`,
        classificationMode: "LOCAL" as const,
        category: "NO_CONFLICT_FREE_GROUP" as const,
        qualification: null,
        foundGroupCount: 1,
        admissibleGroupCount: 0,
        explanation: `Умовне пояснення: у групи ${l}1 лекція перетинається з лекцією іншої дисципліни.`,
      })),
      {
        disciplineId: "d-В",
        classificationMode: "LOCAL",
        category: "LINKED",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 1,
        explanation: "Умовне пояснення: В2 усуває накладки В лише з перевіреним пакетом.",
      },
      {
        disciplineId: "d-Г",
        classificationMode: "LOCAL",
        category: "INDEPENDENT",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: "Умовне пояснення: Г можна змінити окремо в межах П-1.",
      },
    ],
    groupCategories: [
      { groupId: "g-А1", disciplineId: "d-А", compatibility: "NOT_FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "NOT_FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-В1", disciplineId: "d-В", compatibility: "NOT_FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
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
          mode: "LOCAL",
          conditions: [
            { disciplineId: "d-А", groupId: "g-А1" },
            { disciplineId: "d-Б", groupId: "g-Б1" },
            { disciplineId: "d-В", groupId: "g-В2" },
          ],
          proofScope: "FULL_PLAN",
          explanation: "Умовне пояснення: заміна усуває накладки Г у цьому контексті; конфлікти інших дисциплін лишаються.",
        },
        packageIds: [],
      },
    ],
    linkedPackages: [
      {
        id: "p-1",
        targetDisciplineId: "d-В",
        targetGroupId: "g-В2",
        mode: "LOCAL",
        proofScope: "FULL_PLAN",
        changes: [
          { disciplineId: "d-В", fromGroupId: "g-В1", toGroupId: "g-В2" },
          { disciplineId: "d-Г", fromGroupId: "g-Г2", toGroupId: "g-Г1" },
        ],
        conditions: [
          { disciplineId: "d-А", groupId: "g-А1" },
          { disciplineId: "d-Б", groupId: "g-Б1" },
        ],
        remainingConflicts: [
          {
            lessonIds: ["l-А1-лекція", "l-Б1-лекція"],
            day: 1,
            overlapStartTime: "10:00",
            overlapEndTime: "11:20",
            weeks: Array.from({ length: 14 }, (_, i) => i + 1),
            isInevitable: true,
            proofScope: "FULL_PLAN",
            explanation: "Умовне пояснення: лекції А1 і Б1 лишаються в конфлікті.",
          },
        ],
        isExample: true,
        explanation: "Умовне пояснення: пакет усуває накладки В; конфлікт А1/Б1 лишається.",
      },
    ],
    catalog,
    calendarOverlaps: [
      overlap(["l-А1-лекція", "l-Б1-лекція"], "CROSS_DISCIPLINE", { jointGroupIds: ["g-А1", "g-Б1"], isInevitable: true, proofScope: "FULL_PLAN" }),
      overlap(["l-А1-лекція", "l-В1"], "CROSS_DISCIPLINE", { jointGroupIds: ["g-А1", "g-В1"], overlapStartTime: "10:30", isInevitable: false, proofScope: "FULL_PLAN" }),
      overlap(["l-Б1-лекція", "l-Г2"], "CROSS_DISCIPLINE", { jointGroupIds: ["g-Б1", "g-Г2"], overlapStartTime: "11:00", isInevitable: null, proofScope: null }),
    ],
    registrationGuide: [],
    warnings: [
      { code: "LOCAL_CLASSIFICATION", disciplineIds: ["d-А", "d-Б", "d-В", "d-Г"], message: "Категорії локальні за П-1 і не гарантують сумісності всього розкладу." },
    ],
  },
) satisfies AnalysisDTO;
