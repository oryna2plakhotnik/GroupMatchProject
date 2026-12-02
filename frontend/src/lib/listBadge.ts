// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.

export type ListBadgeKind = "no-classes" | "needs-matching" | "not-found" | "complete" | "incomplete";

export function listBadge(_status: string, _dataComplete: boolean): ListBadgeKind {
  return "incomplete";
}

export function selectionSurvives(_selectedId: string | null, _visibleIds: readonly string[]): boolean {
  return false;
}
