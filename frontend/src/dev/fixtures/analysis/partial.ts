// МОК для розробки — не результат аналізу. COMPLETED, PARTIAL (за мотивами D4).
// Є: UNCHECKED-групи (А2, В1), ONLY_VERIFIED_OPTION (А, Б, Г), неврахована дисципліна В, UNPLACED-заняття,
// unresolvedRecords, SINGLE із VERIFIED_SUBSET (Д), перетини з isInevitable = null і false (true за PARTIAL заборонено)
// та орієнтири запису з VERIFIED_SUBSET. Б2 перетинається з єдиною перевіреною А1, Г1 — з єдиною перевіреною Б1.
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson, overlap } from "./builders";

const disciplines = [
  discipline("d-А", "Дисципліна А"),
  discipline("d-Б", "Дисципліна Б"),
  discipline("d-В", "Дисципліна В", "NEEDS_MATCHING_CONFIRMATION"),
  discipline("d-Г", "Дисципліна Г"),
  discipline("d-Д", "Дисципліна Д"),
];

const groups = [
  group("g-А1", "d-А", "А1", ["l-А1"]),
  group("g-А2", "d-А", "А2", ["l-А2"], "UNCHECKED_MISSING_DATA"),
  group("g-Б1", "d-Б", "Б1", ["l-Б1"]),
  group("g-Б2", "d-Б", "Б2", ["l-Б2"]),
  group("g-В1", "d-В", "В1", ["l-В1"], "UNCHECKED_MISSING_DATA"),
  group("g-Г1", "d-Г", "Г1", ["l-Г1"]),
  group("g-Г2", "d-Г", "Г2", ["l-Г2"]),
  group("g-Д1", "d-Д", "Д1", ["l-Д1"]),
  group("g-Д2", "d-Д", "Д2", ["l-Д2"]),
];

const lessons = [
  lesson({ id: "l-А1", disciplineId: "d-А", groupIds: ["g-А1"], day: 1, startTime: "08:30", endTime: "09:50" }),
  lesson({ id: "l-А2", disciplineId: "d-А", groupIds: ["g-А2"], day: null, startTime: null, endTime: null, weeks: null, unplacedReasons: ["MISSING_DAY", "MISSING_TIME", "MISSING_WEEKS"] }),
  lesson({ id: "l-Б1", disciplineId: "d-Б", groupIds: ["g-Б1"], day: 2, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Б2", disciplineId: "d-Б", groupIds: ["g-Б2"], day: 1, startTime: "09:00", endTime: "10:20" }),
  lesson({ id: "l-В1", disciplineId: "d-В", groupIds: ["g-В1"], day: 4, startTime: "10:00", endTime: "11:20", unplacedReasons: ["MAPPING_UNCONFIRMED"] }),
  lesson({ id: "l-Г1", disciplineId: "d-Г", groupIds: ["g-Г1"], day: 2, startTime: "10:30", endTime: "11:50" }),
  lesson({ id: "l-Г2", disciplineId: "d-Г", groupIds: ["g-Г2"], day: 3, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Д1", disciplineId: "d-Д", groupIds: ["g-Д1"], day: 4, startTime: "13:00", endTime: "14:20" }),
  lesson({ id: "l-Д2", disciplineId: "d-Д", groupIds: ["g-Д2"], day: 5, startTime: "13:00", endTime: "14:20" }),
];

export const catalog = {
  disciplines,
  groups,
  lessons,
  unresolvedRecords: [
    {
      id: "r-1",
      fileId: "mock-file",
      disciplineId: null,
      groupIds: [],
      location: "мок, рядок 12",
      code: "UNRESOLVED_MEMBERSHIP" as const,
      message: "Невідомо, до яких груп належить заняття.",
    },
  ],
  issues: [],
};

const noReplacement = { replacementType: null, singleReplacement: null, packageIds: [] };

export const partial = completed(
  "mock-partial",
  { coverage: "PARTIAL", outcome: "COMPATIBLE_SELECTION_FOUND" },
  {
    scope: {
      includedDisciplineIds: ["d-А", "d-Б", "d-Г", "d-Д"],
      includedGroupIds: ["g-А1", "g-Б1", "g-Б2", "g-Г1", "g-Г2", "g-Д1", "g-Д2"],
      unaccountedDisciplineIds: ["d-В"],
      uncheckedGroupIds: ["g-А2", "g-В1"],
    },
    disciplineAnalysis: [
      ...["А", "Б", "Г"].map((l) => ({
        disciplineId: `d-${l}`,
        classificationMode: "GLOBAL" as const,
        category: null,
        qualification: "ONLY_VERIFIED_OPTION" as const,
        foundGroupCount: 2,
        admissibleGroupCount: 1,
        explanation: `Умовне пояснення: серед перевірених варіантів допустима лише одна група ${l}.`,
      })),
      {
        disciplineId: "d-В",
        classificationMode: "NONE",
        category: null,
        qualification: "UNVERIFIED",
        foundGroupCount: 1,
        admissibleGroupCount: null,
        explanation: "Умовне пояснення: немає жодної повної підтвердженої групи.",
      },
      {
        disciplineId: "d-Д",
        classificationMode: "GLOBAL",
        category: "INDEPENDENT",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: "Умовне пояснення: Д можна змінити окремо в перевіреній частині.",
      },
    ],
    groupCategories: [
      { groupId: "g-А1", disciplineId: "d-А", compatibility: "FEASIBLE", ...noReplacement },
      { groupId: "g-А2", disciplineId: "d-А", compatibility: "UNCHECKED", ...noReplacement },
      { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "FEASIBLE", ...noReplacement },
      { groupId: "g-Б2", disciplineId: "d-Б", compatibility: "NOT_FEASIBLE", ...noReplacement },
      { groupId: "g-В1", disciplineId: "d-В", compatibility: "UNCHECKED", ...noReplacement },
      { groupId: "g-Г1", disciplineId: "d-Г", compatibility: "NOT_FEASIBLE", ...noReplacement },
      { groupId: "g-Г2", disciplineId: "d-Г", compatibility: "FEASIBLE", ...noReplacement },
      { groupId: "g-Д1", disciplineId: "d-Д", compatibility: "FEASIBLE", ...noReplacement },
      {
        groupId: "g-Д2",
        disciplineId: "d-Д",
        compatibility: "FEASIBLE",
        replacementType: "SINGLE",
        singleReplacement: {
          fromGroupId: "g-Д1",
          toGroupId: "g-Д2",
          mode: "GLOBAL",
          conditions: [
            { disciplineId: "d-А", groupId: "g-А1" },
            { disciplineId: "d-Б", groupId: "g-Б1" },
            { disciplineId: "d-Г", groupId: "g-Г2" },
          ],
          proofScope: "VERIFIED_SUBSET",
          explanation: "Умовне пояснення: заміна Д1 → Д2 доведена лише для перевіреної частини.",
        },
        packageIds: [],
      },
    ],
    linkedPackages: [],
    catalog,
    calendarOverlaps: [
      overlap(["l-А1", "l-Б2"], "CROSS_DISCIPLINE", { overlapStartTime: "09:00", overlapEndTime: "09:50", isInevitable: null, proofScope: null }),
      overlap(["l-Б1", "l-Г1"], "CROSS_DISCIPLINE", { day: 2, overlapStartTime: "10:30", overlapEndTime: "11:20", isInevitable: false, proofScope: "VERIFIED_SUBSET" }),
    ],
    registrationGuide: [
      {
        disciplineId: "d-А",
        groupId: "g-А1",
        kind: "FIRST_BY_LIMITED_CHOICE",
        admissibleGroupCount: 1,
        reserveTypes: [],
        proofScope: "VERIFIED_SUBSET",
        message: "Умовне пояснення: серед перевірених варіантів допустима одна група; лише для перевіреної частини.",
      },
      {
        disciplineId: "d-Д",
        groupId: null,
        kind: "OPTIONS_OVERVIEW",
        admissibleGroupCount: 2,
        reserveTypes: ["SINGLE"],
        proofScope: "VERIFIED_SUBSET",
        message: "Умовне пояснення: дві допустимі групи; лише для перевіреної частини.",
      },
    ],
    warnings: [
      { code: "PARTIAL_DATA", disciplineIds: ["d-А", "d-В"], message: "Результат має часткове покриття: частину груп не перевірено." },
    ],
  },
) satisfies AnalysisDTO;
