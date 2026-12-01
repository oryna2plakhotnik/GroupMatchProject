// МОК для розробки — не результат аналізу. Фікстура екранування (Епік 6, §11): небезпечні символи в назвах,
// поясненнях і попередженнях. Звіт має вивести їх лише текстом. Не імпортується поза dev-маршрутом і тестами.
import type { AnalysisDTO } from "../../../api";
import { completed, discipline, group, lesson } from "./builders";

export const EVIL = `<script>alert(1)</script> & "А" 'Б'`;

const disciplines = [discipline("d-evil", `Дисципліна ${EVIL}`)];
const groups = [group("g-evil", "d-evil", `Група ${EVIL}`, ["l-evil"])];
const lessons = [lesson({ id: "l-evil", disciplineId: "d-evil", groupIds: ["g-evil"] })];

export const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };

export const escaping = completed(
  "mock-escaping",
  { coverage: "FULL", outcome: "COMPATIBLE_SELECTION_FOUND" },
  {
    scope: { includedDisciplineIds: ["d-evil"], includedGroupIds: ["g-evil"], unaccountedDisciplineIds: [], uncheckedGroupIds: [] },
    disciplineAnalysis: [
      {
        disciplineId: "d-evil",
        classificationMode: "GLOBAL",
        category: "ONLY_COMPATIBLE",
        qualification: null,
        foundGroupCount: 1,
        admissibleGroupCount: 1,
        explanation: `Пояснення ${EVIL}`,
      },
    ],
    groupCategories: [
      { groupId: "g-evil", disciplineId: "d-evil", compatibility: "FEASIBLE", replacementType: null, singleReplacement: null, packageIds: [] },
    ],
    linkedPackages: [],
    catalog,
    calendarOverlaps: [],
    registrationGuide: [],
    warnings: [{ code: "PARTIAL_DATA", disciplineIds: ["d-evil"], message: `Попередження ${EVIL}` }],
  },
) satisfies AnalysisDTO;
