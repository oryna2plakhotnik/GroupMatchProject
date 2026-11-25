// МОК для розробки — не результат аналізу. COMPLETED, PARTIAL (за мотивами D4).
// Є: UNCHECKED-група (А2), ONLY_VERIFIED_OPTION (А), неврахована дисципліна (В), UNPLACED-заняття, unresolvedRecords.
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson } from "./builders";

const disciplines = [
  discipline("d-А", "Дисципліна А"),
  discipline("d-Б", "Дисципліна Б"),
  discipline("d-В", "Дисципліна В", "NOT_FOUND_IN_SCHEDULE"),
];

const groups = [
  group("g-А1", "d-А", "А1", ["l-А1"]),
  group("g-А2", "d-А", "А2", ["l-А2"], "UNCHECKED_MISSING_DATA"),
  group("g-Б1", "d-Б", "Б1", ["l-Б1"]),
  group("g-Б2", "d-Б", "Б2", ["l-Б2"]),
  group("g-В1", "d-В", "В1", ["l-В1"], "UNCHECKED_MISSING_DATA"),
];

const lessons = [
  lesson({ id: "l-А1", disciplineId: "d-А", groupIds: ["g-А1"], day: 1, startTime: "08:30", endTime: "09:50" }),
  lesson({ id: "l-А2", disciplineId: "d-А", groupIds: ["g-А2"], day: null, startTime: null, endTime: null, weeks: null, unplacedReasons: ["MISSING_DAY", "MISSING_TIME", "MISSING_WEEKS"] }),
  lesson({ id: "l-Б1", disciplineId: "d-Б", groupIds: ["g-Б1"], day: 2, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Б2", disciplineId: "d-Б", groupIds: ["g-Б2"], day: 3, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-В1", disciplineId: "d-В", groupIds: ["g-В1"], day: 4, startTime: "10:00", endTime: "11:20", unplacedReasons: ["MAPPING_UNCONFIRMED"] }),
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

export const partial = completed(
  "mock-partial",
  { coverage: "PARTIAL", outcome: "COMPATIBLE_SELECTION_FOUND" },
  {
    scope: {
      includedDisciplineIds: ["d-А", "d-Б"],
      includedGroupIds: ["g-А1", "g-Б1", "g-Б2"],
      unaccountedDisciplineIds: ["d-В"],
      uncheckedGroupIds: ["g-А2", "g-В1"],
    },
    disciplineAnalysis: [
      {
        disciplineId: "d-А",
        classificationMode: "GLOBAL",
        category: null,
        qualification: "ONLY_VERIFIED_OPTION",
        foundGroupCount: 2,
        admissibleGroupCount: 1,
        explanation: "Умовне пояснення: серед перевірених варіантів лише А1.",
      },
      {
        disciplineId: "d-Б",
        classificationMode: "GLOBAL",
        category: "INDEPENDENT",
        qualification: null,
        foundGroupCount: 2,
        admissibleGroupCount: 2,
        explanation: "Умовне пояснення: Б можна змінити окремо в перевіреній частині.",
      },
      {
        disciplineId: "d-В",
        classificationMode: "NONE",
        category: null,
        qualification: "UNVERIFIED",
        foundGroupCount: 1,
        admissibleGroupCount: null,
        explanation: "Умовне пояснення: немає жодної повної підтвердженої групи.",
      },
    ],
    groupCategories: [
      { groupId: "g-А1", disciplineId: "d-А", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-А2", disciplineId: "d-А", compatibility: "UNCHECKED", replacementType: null, singleReplacement: null, packageIds: [] },
      { groupId: "g-Б1", disciplineId: "d-Б", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
      {
        groupId: "g-Б2",
        disciplineId: "d-Б",
        compatibility: "FEASIBLE",
        replacementType: "SINGLE",
        singleReplacement: {
          fromGroupId: "g-Б1",
          toGroupId: "g-Б2",
          mode: "GLOBAL",
          conditions: [{ disciplineId: "d-А", groupId: "g-А1" }],
          proofScope: "VERIFIED_SUBSET",
          explanation: "Умовне пояснення: заміна Б1 → Б2 доведена лише для перевіреної частини.",
        },
        packageIds: [],
      },
      { groupId: "g-В1", disciplineId: "d-В", compatibility: "UNCHECKED", replacementType: null, singleReplacement: null, packageIds: [] },
    ],
    linkedPackages: [],
    catalog,
    calendarOverlaps: [],
    registrationGuide: [],
    warnings: [
      { code: "PARTIAL_DATA", disciplineIds: ["d-А", "d-В"], message: "Результат має часткове покриття: частину груп не перевірено." },
    ],
  },
) satisfies AnalysisDTO;
