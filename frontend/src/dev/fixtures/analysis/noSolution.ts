// МОК для розробки — не результат аналізу. COMPLETED, FULL, сумісного рішення немає (за мотивами D3.1, D3.2).
// Режим LOCAL (П-1). Єдині групи А1 і Б1 мають лекції в один час (неминучий перетин): NOT_FEASIBLE для обох,
// NO_CONFLICT_FREE_GROUP для А і Б. В1 перетинається з А1 і Б1, а В2 — з Г1, тому усунути накладки В можна лише
// пакетом В1 → В2 + Г1 → Г2; конфлікт А1/Б1 у пакеті лишається (`remainingConflicts`). Г має ще й окрему
// SINGLE-заміну Г1 → Г2 (єдина SINGLE у фікстурі, тому попередження NOT_COMPOSABLE немає).
// `calendarOverlaps` повний: усі геометричні пари PLACEABLE-занять (overlapOverviewComplete = true).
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
  lesson({ id: "l-В2", disciplineId: "d-В", groupIds: ["g-В2"], day: 2, startTime: "13:00", endTime: "14:20" }),
  lesson({ id: "l-Г1", disciplineId: "d-Г", groupIds: ["g-Г1"], day: 2, startTime: "13:30", endTime: "14:50" }),
  lesson({ id: "l-Г2", disciplineId: "d-Г", groupIds: ["g-Г2"], day: 3, startTime: "10:00", endTime: "11:20" }),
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
        explanation: `Умовне пояснення: лекція єдиної групи ${l}1 перетинається з лекцією іншої дисципліни.`,
      })),
      {
        disciplineId: "d-В",
        classificationMode: "LOCAL",
        category: "LINKED",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 1,
        explanation: "Умовне пояснення: зміна В допустима лише разом із перевіреним пакетом.",
      },
      {
        disciplineId: "d-Г",
        classificationMode: "LOCAL",
        category: "INDEPENDENT",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: "Умовне пояснення: Г можна змінити окремо в межах П-1; Г також бере участь у пакеті для В.",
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
            { disciplineId: "d-В", groupId: "g-В1" },
          ],
          proofScope: "FULL_PLAN",
          explanation: "Умовне пояснення: заміна Г1 → Г2 не додає накладок у цьому контексті; конфлікти інших дисциплін лишаються.",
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
          { disciplineId: "d-Г", fromGroupId: "g-Г1", toGroupId: "g-Г2" },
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
      overlap(["l-А1-лекція", "l-Б1-лекція"], "CROSS_DISCIPLINE", { isInevitable: true, proofScope: "FULL_PLAN" }),
      overlap(["l-А1-лекція", "l-В1"], "CROSS_DISCIPLINE", { overlapStartTime: "10:30", isInevitable: false, proofScope: "FULL_PLAN" }),
      overlap(["l-Б1-лекція", "l-В1"], "CROSS_DISCIPLINE", { overlapStartTime: "10:30", isInevitable: null, proofScope: null }),
      overlap(["l-В2", "l-Г1"], "CROSS_DISCIPLINE", { day: 2, overlapStartTime: "13:30", overlapEndTime: "14:20", isInevitable: false, proofScope: "FULL_PLAN" }),
    ],
    registrationGuide: [],
    warnings: [
      { code: "LOCAL_CLASSIFICATION", disciplineIds: ["d-А", "d-Б", "d-В", "d-Г"], message: "Категорії локальні за П-1 і не гарантують сумісності всього розкладу." },
    ],
  },
) satisfies AnalysisDTO;
