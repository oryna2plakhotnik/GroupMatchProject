import type { AnalysisDetails, CalendarOverlapDTO } from "../api";

// «Неминучий за будь-якої групи» (`forcedConflicts`, api.md §8) на сторінці й у звіті. Лише відповідність пар із DTO:
// які пари входять до блоку, визначає backend; сама пара неминучою не стає (`isInevitable` лишається `null`).

/** Ключ пари занять: порядок id не важить. */
const pairKey = (pair: readonly [string, string]): string => (pair[0] < pair[1] ? `${pair[0]}|${pair[1]}` : `${pair[1]}|${pair[0]}`);

/** Пари всіх груп усіх дисциплін блоку; пара, що повторюється, лишається однією. */
export function forcedPairKeys(forcedConflicts: AnalysisDetails["forcedConflicts"]): ReadonlySet<string> {
  return new Set(forcedConflicts.flatMap((f) => f.groups.flatMap((g) => g.overlapLessonIds.map(pairKey))));
}

/** Чи входить пара до блоку «неминучий за будь-якої групи». */
export const isForcedPair = (keys: ReadonlySet<string>, pair: readonly [string, string]): boolean => keys.has(pairKey(pair));

/** Запис пари в `calendarOverlaps` (порядок id не важить): з нього звіт бере день, час і тижні. Немає — `undefined`. */
export function overlapOfPair(overlaps: readonly CalendarOverlapDTO[], pair: readonly [string, string]): CalendarOverlapDTO | undefined {
  const key = pairKey(pair);
  return overlaps.find((o) => pairKey(o.lessonIds) === key);
}
