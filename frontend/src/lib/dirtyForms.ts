// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.
import type { CloseDecision } from "./closeDecision";

export interface DirtyEntry {
  scope: string;
  label: string;
  dirty: boolean;
  createdGroups: number;
}

export interface DirtyStore {
  set(id: string, entry: DirtyEntry): void;
  remove(id: string): void;
  entries(): DirtyEntry[];
}

export function createDirtyStore(): DirtyStore {
  return { set: () => {}, remove: () => {}, entries: () => [] };
}

export function hasUnsaved(_entries: readonly DirtyEntry[]): boolean {
  return false;
}

export function leaveDecision(
  _entries: readonly DirtyEntry[],
  _scope: string | undefined,
  _busy: boolean,
): CloseDecision & { labels: string[] } {
  return { kind: "blocked", labels: [] };
}
