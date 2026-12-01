import { ApiError, type ReplacementImpactDTO } from "../api";

/** 409: заміна видалить залежні правки, потрібне явне підтвердження студента (api.md §10). */
export const isReplacementConfirmationRequired = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.code === "REPLACEMENT_CONFIRMATION_REQUIRED";

/** 409: файл уже змінено (інша вкладка чи заміна): наслідки застаріли, дані треба оновити. */
export const isGenerationConflict = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.code === "FILE_GENERATION_CONFLICT";

/** Що буде втрачено, одним рядком на ненульову категорію. Конкретних назв сутностей DTO не дає: показуємо кількості. */
export function impactLines(impact: ReplacementImpactDTO): string[] {
  const lines: string[] = [];
  if (impact.affectedEditCount > 0) lines.push(`Правки й видалення записів: ${impact.affectedEditCount}.`);
  if (impact.affectedManualEntityIds.length > 0)
    lines.push(`Групи й заняття, додані вручну до цього файлу: ${impact.affectedManualEntityIds.length}.`);
  if (impact.affectedMappingDisciplineIds.length > 0)
    lines.push(`Підтверджені зіставлення дисциплін: ${impact.affectedMappingDisciplineIds.length}.`);
  if (impact.affectedDuplicateDecisionCount > 0)
    lines.push(`Рішення щодо дублів: ${impact.affectedDuplicateDecisionCount}.`);
  return lines;
}

export const hasLoss = (impact: ReplacementImpactDTO): boolean => impactLines(impact).length > 0;

/** Наслідки заміни, не пов'язані з правками (api.md §6): очищення результату, а для ІНП ще й скидання підтвердження переліку. */
export function effectsNote(sourceType: "INP" | "SCHEDULE"): string {
  return sourceType === "INP"
    ? "Підтвердження переліку дисциплін буде скинуто, а поточний результат аналізу очищено."
    : "Поточний результат аналізу буде очищено.";
}
