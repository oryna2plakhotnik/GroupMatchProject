import { ApiError, type FileDTO, type ReplacementImpactDTO } from "../api";

/** 409: заміна видалить залежні правки, потрібне явне підтвердження студента (api.md §10). */
export const isReplacementConfirmationRequired = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.code === "REPLACEMENT_CONFIRMATION_REQUIRED";

/** 409: файл уже змінено (інша вкладка чи заміна): наслідки застаріли, дані треба оновити. */
export const isGenerationConflict = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 409 && error.code === "FILE_GENERATION_CONFLICT";

/** 412: ревізія даних змінилась (інша вкладка чи дія): показані наслідки могли застаріти. */
export const isRevisionMismatch = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 412 && error.code === "INPUT_REVISION_MISMATCH";

/** Заміну пропонуємо лише файлам в остаточному стані: не опрацьованим (FAILED) і опрацьованим. */
export const canReplace = (file: Pick<FileDTO, "status"> | undefined): boolean =>
  file !== undefined && ["FAILED", "PROCESSED", "PROCESSED_WITH_WARNINGS"].includes(file.status);

/** Що буде втрачено, одним рядком на ненульову категорію. Конкретних назв сутностей DTO не дає: показуємо кількості. */
export function impactLines(impact: ReplacementImpactDTO): string[] {
  const lines: string[] = [];
  if (impact.affectedEditCount > 0) lines.push(`Правки й видалення записів: ${impact.affectedEditCount}.`);
  if (impact.affectedManualEntityIds.length > 0)
    lines.push(`Групи й заняття, додані вручну й пов'язані з цим файлом: ${impact.affectedManualEntityIds.length}.`);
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
    ? "Підтвердження переліку дисциплін і груп зачеплених дисциплін буде скинуто, а поточний результат аналізу очищено."
    : "Підтвердження груп зачеплених дисциплін буде скинуто, а поточний результат аналізу очищено.";
}
