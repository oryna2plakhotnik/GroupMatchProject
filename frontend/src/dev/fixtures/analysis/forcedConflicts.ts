// МОК для розробки — не результат аналізу. COMPLETED, FULL, сумісного рішення немає, є блок `forcedConflicts`
// (рішення Т1, 2026-12-02; api.md §8 «ForcedConflict»). Приклад з опису PR #202:
// Р має дві групи (Р1 — Пн 15:00, Р2 — Пн 13:30), Я — єдину групу Я1 (Пн 13:30), В — лекцію й єдину групу В1
// (лекція Пн 13:30, В1 — Пн 15:00). Р1 перетинається з В1, Р2 — з Я1 і лекцією В: кожна група Р має накладку із
// заняттям, обов'язковим за будь-якого вибору. Окремі пари лишаються `isInevitable = null`; пара Я1 ↔ лекція В
// неминуча (`true`) і в блок не входить. Режим LOCAL (П-1), заміни й пакетів немає.
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson, overlap } from "./builders";

const disciplines = ["Р", "Я", "В"].map((l) => discipline(`d-${l}`, `Дисципліна ${l}`));

const groups = [
  group("g-Р1", "d-Р", "Р1", ["l-Р1", "l-Р-лекція"]),
  group("g-Р2", "d-Р", "Р2", ["l-Р2", "l-Р-лекція"]),
  group("g-Я1", "d-Я", "Я1", ["l-Я1"]),
  group("g-В1", "d-В", "В1", ["l-В1", "l-В-лекція"]),
];

const lessons = [
  lesson({ id: "l-Р1", disciplineId: "d-Р", groupIds: ["g-Р1"], day: 1, startTime: "15:00", endTime: "16:20" }),
  lesson({ id: "l-Р2", disciplineId: "d-Р", groupIds: ["g-Р2"], day: 1, startTime: "13:30", endTime: "14:50" }),
  lesson({ id: "l-Р-лекція", disciplineId: "d-Р", groupIds: ["g-Р1", "g-Р2"], type: "LECTURE", day: 2, startTime: "10:00", endTime: "11:20" }),
  lesson({ id: "l-Я1", disciplineId: "d-Я", groupIds: ["g-Я1"], day: 1, startTime: "13:30", endTime: "14:50" }),
  lesson({ id: "l-В1", disciplineId: "d-В", groupIds: ["g-В1"], day: 1, startTime: "15:00", endTime: "16:20" }),
  lesson({ id: "l-В-лекція", disciplineId: "d-В", groupIds: ["g-В1"], type: "LECTURE", day: 1, startTime: "13:30", endTime: "14:50" }),
];

export const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };

const noReplacement = { replacementType: null, singleReplacement: null, packageIds: [] };

export const forcedConflicts = completed(
  "mock-forced-conflicts",
  { coverage: "FULL", outcome: "NO_COMPATIBLE_SOLUTION" },
  {
    scope: {
      includedDisciplineIds: disciplines.map((d) => d.id),
      includedGroupIds: groups.map((g) => g.id),
      unaccountedDisciplineIds: [],
      uncheckedGroupIds: [],
    },
    disciplineAnalysis: [
      ["Р", 2],
      ["Я", 1],
      ["В", 1],
    ].map(([l, n]) => ({
      disciplineId: `d-${l}`,
      classificationMode: "LOCAL" as const,
      category: "NO_CONFLICT_FREE_GROUP" as const,
      qualification: null,
      foundGroupCount: n as number,
      admissibleGroupCount: 0,
      explanation: `Умовне пояснення: жодна група ${l} не має локально допустимого вибору.`,
    })),
    groupCategories: groups.map((g) => ({ groupId: g.id, disciplineId: g.disciplineId, compatibility: "NOT_FEASIBLE" as const, ...noReplacement })),
    linkedPackages: [],
    catalog,
    calendarOverlaps: [
      overlap(["l-Р1", "l-В1"], "CROSS_DISCIPLINE", { overlapStartTime: "15:00", overlapEndTime: "16:20" }),
      overlap(["l-Р2", "l-Я1"], "CROSS_DISCIPLINE", { overlapStartTime: "13:30", overlapEndTime: "14:50" }),
      overlap(["l-Р2", "l-В-лекція"], "CROSS_DISCIPLINE", { overlapStartTime: "13:30", overlapEndTime: "14:50" }),
      overlap(["l-Я1", "l-В-лекція"], "CROSS_DISCIPLINE", {
        overlapStartTime: "13:30",
        overlapEndTime: "14:50",
        isInevitable: true,
        proofScope: "FULL_PLAN",
      }),
    ],
    forcedConflicts: [
      {
        disciplineId: "d-Р",
        groups: [
          { groupId: "g-Р1", overlapLessonIds: [["l-Р1", "l-В1"]] },
          {
            groupId: "g-Р2",
            overlapLessonIds: [
              ["l-Р2", "l-Я1"],
              ["l-Р2", "l-В-лекція"],
            ],
          },
        ],
        proofScope: "FULL_PLAN",
        explanation:
          "Умовне пояснення: кожна група цієї дисципліни перетинається із заняттям, обов'язковим за будь-якого вибору: " +
          "уникнути накладки заміною групи неможливо, можна лише обрати, з ким перетинатися.",
      },
    ],
    registrationGuide: [],
    warnings: [
      {
        code: "LOCAL_CLASSIFICATION",
        disciplineIds: disciplines.map((d) => d.id),
        message: "Категорії локальні за П-1 і не гарантують сумісності всього розкладу.",
      },
    ],
  },
) satisfies AnalysisDTO;

// Те саме, але з неперевіреною дисципліною Z (група Z1 без днів, часу й тижнів): покриття PARTIAL. Блок за
// PARTIAL будується лише тому, що в Р і в дисциплін занять-контексту (Я, В) немає неперевірених груп;
// `proofScope = VERIFIED_SUBSET`. Пара Я1 ↔ лекція В лишається `true`, але з `VERIFIED_SUBSET`: обидві її дисципліни
// повністю перевірені, а неперевірена Z на пару не впливає (issue #210; domain-model.md §9).
const base = forcedConflicts.details;
if (!base) throw new Error("МОК forcedConflicts має details");

const partialDisciplines = [...disciplines, discipline("d-Z", "Дисципліна Z")];
const partialGroups = [...groups, group("g-Z1", "d-Z", "Z1", ["l-Z1"], "UNCHECKED_MISSING_DATA")];
const partialLessons = [
  ...lessons,
  lesson({
    id: "l-Z1",
    disciplineId: "d-Z",
    groupIds: ["g-Z1"],
    day: null,
    startTime: null,
    endTime: null,
    weeks: null,
    unplacedReasons: ["MISSING_DAY", "MISSING_TIME", "MISSING_WEEKS"],
  }),
];

export const partialCatalog = { disciplines: partialDisciplines, groups: partialGroups, lessons: partialLessons, unresolvedRecords: [], issues: [] };

export const forcedConflictsPartial = {
  ...forcedConflicts,
  id: "mock-forced-conflicts-partial",
  coverage: "PARTIAL",
  details: {
    ...base,
    scope: { ...base.scope, unaccountedDisciplineIds: ["d-Z"], uncheckedGroupIds: ["g-Z1"] },
    disciplineAnalysis: [
      ...base.disciplineAnalysis,
      {
        disciplineId: "d-Z",
        classificationMode: "NONE" as const,
        category: null,
        qualification: "UNVERIFIED" as const,
        foundGroupCount: 1,
        admissibleGroupCount: null,
        explanation: "Немає жодної повної підтвердженої групи: дисципліну не враховано в перевірці.",
      },
    ],
    groupCategories: [
      ...base.groupCategories,
      { groupId: "g-Z1", disciplineId: "d-Z", compatibility: "UNCHECKED" as const, ...noReplacement },
    ],
    catalog: partialCatalog,
    calendarOverlaps: base.calendarOverlaps.map((o) =>
      o.isInevitable === true ? { ...o, proofScope: "VERIFIED_SUBSET" as const } : o,
    ),
    forcedConflicts: base.forcedConflicts.map((f) => ({
      ...f,
      proofScope: "VERIFIED_SUBSET" as const,
      explanation: `${f.explanation} Лише для перевіреної частини: неперевірені групи й дисципліни решти ІНП ці дисципліни не змінюють.`,
    })),
    warnings: [
      { code: "PARTIAL_DATA" as const, disciplineIds: ["d-Z"], message: "Дані неповні: висновки стосуються лише перевіреної частини." },
      ...base.warnings,
      { code: "NO_SOLUTION_IN_SCOPE" as const, disciplineIds: ["d-Р", "d-Я", "d-В"], message: "У перевіреній частині спільного сумісного набору немає; для всього ІНП це не доведено." },
    ],
  },
} satisfies AnalysisDTO;
