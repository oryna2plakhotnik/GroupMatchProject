// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export function neighbourIds(_ids: readonly string[], _removedId: string): string[] {
  return [];
}

export function removalFocusCandidates(
  _removedId: string,
  _orderedIds: readonly string[],
  _fallbackIds: readonly string[],
): (string | null)[] {
  return [];
}

export function firstExistingId(
  _candidates: readonly (string | null)[],
  _exists: (id: string) => boolean,
): string | null | undefined {
  return undefined;
}
