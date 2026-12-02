// Куди повернути фокус, коли елемент, що його відкрив, зник (видалено групу чи заняття). Фокус не губиться на <body>.

/** Спершу сусіди після видаленого, потім попередні від найближчого. Видаленого немає в переліку — порожньо. */
export function neighbourIds(ids: readonly string[], removedId: string): string[] {
  const index = ids.indexOf(removedId);
  if (index < 0) return [];
  return [...ids.slice(index + 1), ...ids.slice(0, index).reverse()];
}

/** Кандидати для фокуса: сусіди, запасні елементи й наприкінці заголовок деталей (`null`). */
export function removalFocusCandidates(
  removedId: string,
  orderedIds: readonly string[],
  fallbackIds: readonly string[],
): (string | null)[] {
  return [...neighbourIds(orderedIds, removedId), ...fallbackIds, null];
}

/**
 * Перший наявний кандидат: `string` — id елемента, `null` — заголовок (запасний варіант, далі кандидатів не
 * розглядаємо), `undefined` — нічого не знайдено.
 */
export function firstExistingId(
  candidates: readonly (string | null)[],
  exists: (id: string) => boolean,
): string | null | undefined {
  for (const candidate of candidates) {
    if (candidate === null) return null;
    if (exists(candidate)) return candidate;
  }
  return undefined;
}
