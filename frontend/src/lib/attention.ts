import type { DisciplineDTO } from "../api";

type WithDisciplineId = { disciplineId: string | null };

/**
 * Дисципліна «потребує дій» на кроці перевірки: неповні дані, непідтверджене зіставлення з розкладом,
 * дисципліна без знайдених груп, згадка в переліку прогалин (`InputDTO.issues`) або нерозміщений запис розкладу
 * цієї дисципліни (`unresolvedRecords`: за контрактом вони супроводжуються issues, перевірка — захист на випадок
 * розбіжності). Лише подання списку: самі стани й прогалини визначає backend (api.md §3).
 */
export function needsAttention(
  discipline: DisciplineDTO,
  issues: WithDisciplineId[],
  unresolvedRecords: WithDisciplineId[] = [],
): boolean {
  return (
    !discipline.dataComplete ||
    discipline.status === "NEEDS_MATCHING_CONFIRMATION" ||
    discipline.status === "NOT_FOUND_IN_SCHEDULE" ||
    issues.some((issue) => issue.disciplineId === discipline.id) ||
    unresolvedRecords.some((record) => record.disciplineId === discipline.id)
  );
}
