// Список дисциплін Master-Detail на /check: фільтри, вибір активної дисципліни, навігація.
// Лише відбір і порядок для показу: що «потребує дій» (`needsAttention`) і що повне (`DisciplineDTO.dataComplete`),
// визначає backend. Тут бізнес-правил повноти й зіставлення немає.

export type ListFilter = "all" | "attention" | "complete";

/** Склад фільтра на мить входу в режим. Дисципліна не стрибає зі списку, коли студент її виправляє. */
export interface FilterSnapshot {
  filter: ListFilter;
  /** Ідентифікатори, що відповідали фільтру на мить знімка. */
  matching: ReadonlySet<string>;
  /** Усі ідентифікатори на мить знімка: пізніше додана дисципліна не вважається такою, що «випала» з фільтра. */
  known: ReadonlySet<string>;
}

export interface Neighbours {
  previousId: string | null;
  nextId: string | null;
  /** Позиція вибраної у відфільтрованому списку, з одиниці. */
  position: number;
  total: number;
}

interface Listed {
  id: string;
  dataComplete: boolean;
}

export function matchesFilter(filter: ListFilter, discipline: Listed, attentionIds: ReadonlySet<string>): boolean {
  if (filter === "attention") return attentionIds.has(discipline.id);
  if (filter === "complete") return discipline.dataComplete;
  return true;
}

/** Лічильники трьох фільтрів. Дисципліна може бути і «потребує дій», і «повна» (повна, але є прогалина). */
export function filterCounts(
  disciplines: readonly Listed[],
  attentionIds: ReadonlySet<string>,
): { all: number; attention: number; complete: number } {
  return {
    all: disciplines.length,
    attention: disciplines.filter((d) => attentionIds.has(d.id)).length,
    complete: disciplines.filter((d) => d.dataComplete).length,
  };
}

/** Початковий режим: дисципліни, що потребують дій, якщо вони є, інакше всі. */
export function initialFilter(attentionCount: number): ListFilter {
  return attentionCount > 0 ? "attention" : "all";
}

export function takeSnapshot(
  filter: ListFilter,
  disciplines: readonly Listed[],
  attentionIds: ReadonlySet<string>,
): FilterSnapshot {
  return {
    filter,
    matching: new Set(disciplines.filter((d) => matchesFilter(filter, d, attentionIds)).map((d) => d.id)),
    known: new Set(disciplines.map((d) => d.id)),
  };
}

/**
 * Дисципліни, видимі в режимі зі знімка, у початковому порядку (без пересортування).
 * Лишається видимою та, що була в режимі на мить входу, навіть якщо вже не підходить; нова (відсутня в знімку) — лише
 * якщо підходить зараз.
 */
export function visibleDisciplines<T extends Listed>(
  disciplines: readonly T[],
  snapshot: FilterSnapshot,
  attentionIds: ReadonlySet<string>,
): T[] {
  if (snapshot.filter === "all") return [...disciplines];
  return disciplines.filter((d) =>
    snapshot.known.has(d.id) ? snapshot.matching.has(d.id) : matchesFilter(snapshot.filter, d, attentionIds),
  );
}

/** Перша дисципліна, що потребує дій, інакше перша у списку. */
export function initialSelection(visible: readonly Listed[], attentionIds: ReadonlySet<string>): string | null {
  const first = visible.find((d) => attentionIds.has(d.id)) ?? visible[0];
  return first?.id ?? null;
}

/**
 * Вибір після зміни списку: лишається, поки вибрана є; зникла — наступна за нею в попередньому порядку, а за
 * відсутності — найближча попередня.
 */
export function reconcileSelection(
  selectedId: string | null,
  previousIds: readonly string[],
  nextIds: readonly string[],
): string | null {
  if (nextIds.length === 0) return null;
  if (selectedId !== null && nextIds.includes(selectedId)) return selectedId;
  const index = selectedId === null ? -1 : previousIds.indexOf(selectedId);
  if (index < 0) return nextIds[0] ?? null;
  const following = previousIds.slice(index + 1).find((id) => nextIds.includes(id));
  if (following !== undefined) return following;
  const preceding = previousIds
    .slice(0, index)
    .reverse()
    .find((id) => nextIds.includes(id));
  return preceding ?? nextIds[0] ?? null;
}

export function neighbours(ids: readonly string[], selectedId: string | null): Neighbours | null {
  const index = selectedId === null ? -1 : ids.indexOf(selectedId);
  if (index < 0) return null;
  return { previousId: ids[index - 1] ?? null, nextId: ids[index + 1] ?? null, position: index + 1, total: ids.length };
}
