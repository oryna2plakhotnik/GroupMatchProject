// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export type ListFilter = "all" | "attention" | "complete";

export interface FilterSnapshot {
  filter: ListFilter;
  matching: ReadonlySet<string>;
  known: ReadonlySet<string>;
}

export interface Neighbours {
  previousId: string | null;
  nextId: string | null;
  position: number;
  total: number;
}

interface Listed {
  id: string;
  dataComplete: boolean;
}

export function matchesFilter(_filter: ListFilter, _discipline: Listed, _attentionIds: ReadonlySet<string>): boolean {
  return false;
}

export function filterCounts(
  _disciplines: readonly Listed[],
  _attentionIds: ReadonlySet<string>,
): { all: number; attention: number; complete: number } {
  return { all: 0, attention: 0, complete: 0 };
}

export function initialFilter(_attentionCount: number): ListFilter {
  return "all";
}

export function takeSnapshot(
  filter: ListFilter,
  _disciplines: readonly Listed[],
  _attentionIds: ReadonlySet<string>,
): FilterSnapshot {
  return { filter, matching: new Set(), known: new Set() };
}

export function visibleDisciplines<T extends Listed>(
  _disciplines: readonly T[],
  _snapshot: FilterSnapshot,
  _attentionIds: ReadonlySet<string>,
): T[] {
  return [];
}

export function initialSelection(_visible: readonly Listed[], _attentionIds: ReadonlySet<string>): string | null {
  return null;
}

export function reconcileSelection(
  _selectedId: string | null,
  _previousIds: readonly string[],
  _nextIds: readonly string[],
): string | null {
  return null;
}

export function neighbours(_ids: readonly string[], _selectedId: string | null): Neighbours | null {
  return null;
}
