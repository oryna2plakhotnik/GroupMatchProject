import type { DisciplineDTO } from "../api";

/**
 * Дисципліна «потребує дій» на кроці перевірки: неповні дані, непідтверджене зіставлення з розкладом,
 * дисципліна без знайдених груп або згадка в переліку прогалин (`InputDTO.issues`). Лише подання списку:
 * самі стани й прогалини визначає backend (api.md §3).
 */
export function needsAttention(discipline: DisciplineDTO, issues: { disciplineId: string | null }[]): boolean {
  return (
    !discipline.dataComplete ||
    discipline.status === "NEEDS_MATCHING_CONFIRMATION" ||
    discipline.status === "NOT_FOUND_IN_SCHEDULE" ||
    issues.some((issue) => issue.disciplineId === discipline.id)
  );
}
