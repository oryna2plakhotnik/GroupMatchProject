// МОК для розробки — не результат аналізу. COMPLETED, PARTIAL, NO_COMPATIBLE_SOLUTION (api.md §8, NO_SOLUTION_IN_SCOPE).
// Дані й перетини — як у `partial`; усі враховані групи без безконфліктного варіанта, заміни й орієнтири запису відсутні.
import type { AnalysisDTO } from "../../../api";
import { catalog, partial } from "./partial";

const details = partial.details;
if (!details) throw new Error("МОК partial має details");

export { catalog };

export const partialNoSolution = {
  ...partial,
  id: "mock-partial-no-solution",
  outcome: "NO_COMPATIBLE_SOLUTION",
  details: {
    ...details,
    disciplineAnalysis: details.disciplineAnalysis.map((d) =>
      d.qualification === "UNVERIFIED"
        ? d
        : {
            ...d,
            classificationMode: "LOCAL" as const,
            category: "NO_CONFLICT_FREE_GROUP" as const,
            qualification: null,
            admissibleGroupCount: 0,
            explanation: "Умовне пояснення: у перевіреній частині жодна група дисципліни не входить до спільного набору.",
          },
    ),
    groupCategories: details.groupCategories.map((g) => ({
      ...g,
      compatibility: g.compatibility === "UNCHECKED" ? g.compatibility : ("NOT_FEASIBLE" as const),
      replacementType: null,
      singleReplacement: null,
      packageIds: [],
    })),
    registrationGuide: [],
    warnings: [
      ...details.warnings,
      {
        code: "NO_SOLUTION_IN_SCOPE" as const,
        disciplineIds: details.scope.includedDisciplineIds,
        message: "У перевіреній частині спільного сумісного варіанта немає.",
      },
    ],
  },
} satisfies AnalysisDTO;
