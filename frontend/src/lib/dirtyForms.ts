import { closeDecision, type CloseDecision } from "./closeDecision";

// Єдиний реєстр незбережених форм. Його використовують і закриття модальних вікон, і захист переходів (інша
// дисципліна, «Нова сесія», запуск аналізу): окремих систем захисту немає. Чиста структура без React.

export interface DirtyEntry {
  /** Область видимості: ідентифікатор модального вікна або "page" для форм на сторінці. */
  scope: string;
  /** Підпис для діалогу («Нова назва групи 1»). */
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
  const map = new Map<string, DirtyEntry>();
  return {
    set: (id, entry) => void map.set(id, entry),
    remove: (id) => void map.delete(id),
    entries: () => [...map.values()],
  };
}

/** Чи є хоч одна брудна форма (для `beforeunload`). */
export function hasUnsaved(entries: readonly DirtyEntry[]): boolean {
  return entries.some((entry) => entry.dirty);
}

/**
 * Рішення для переходу чи закриття. `scope` обмежує розгляд формами одного модального вікна; без нього враховано всі.
 * `labels` — підписи брудних форм для діалогу.
 */
export function leaveDecision(
  entries: readonly DirtyEntry[],
  scope: string | undefined,
  busy: boolean,
): CloseDecision & { labels: string[] } {
  const relevant = scope === undefined ? entries : entries.filter((entry) => entry.scope === scope);
  const decision = closeDecision({
    dirty: relevant.some((entry) => entry.dirty),
    createdGroups: relevant.reduce((sum, entry) => sum + entry.createdGroups, 0),
    busy,
  });
  return { ...decision, labels: relevant.filter((entry) => entry.dirty).map((entry) => entry.label) };
}
