// Значок дисципліни в списку: один найважливіший стан замість двох чипів (повні відомості — у деталях).
// Стани визначає backend; тут лише вибір, який із них показати.

export type ListBadgeKind = "no-classes" | "needs-matching" | "not-found" | "complete" | "incomplete";

export function listBadge(status: string, dataComplete: boolean): ListBadgeKind {
  if (status === "NO_SCHEDULED_CLASSES") return "no-classes";
  if (status === "NEEDS_MATCHING_CONFIRMATION") return "needs-matching";
  if (status === "NOT_FOUND_IN_SCHEDULE") return "not-found";
  return dataComplete ? "complete" : "incomplete";
}

/** Вибрана дисципліна лишиться у списку після зміни фільтра: тоді захист незбережених змін не потрібен. */
export function selectionSurvives(selectedId: string | null, visibleIds: readonly string[]): boolean {
  return selectedId === null || visibleIds.includes(selectedId);
}
