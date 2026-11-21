/** Типові початки пар і тривалість стандартної пари (UI-підказка; правила часу перевіряє backend). */
export const LESSON_START_PRESETS = ["08:30", "10:00", "11:40", "13:30", "15:00", "16:30", "18:00"] as const;

export const LESSON_DURATION_MIN = 80;

/**
 * Додає хвилини до часу «HH:MM». Повертає null, якщо час некоректний
 * або результат виходить за межі доби (після 23:59).
 */
export function addMinutes(time: string, minutes: number): string | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) return null;
  const total = hours * 60 + mins + minutes;
  if (total < 0 || total > 23 * 60 + 59) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

interface NextEndInput {
  start: string;
  currentEnd: string;
  /** Студент уже змінив кінець вручну. */
  endTouched: boolean;
  /** Початок вибрано зі списку типових початків. */
  fromPreset: boolean;
}

/**
 * Кінець заняття після зміни початку (специфікація: docs/epics/08-data-corrections.md §6.7).
 * Вибір пункту зі списку типових початків перезаписує кінець завжди; введення початку — лише якщо кінець не змінювали вручну.
 * Якщо початок некоректний (зокрема неповний під час введення) або початок + 80 хв перевищує 23:59,
 * кінець порахувати не можна: автоматично підставлений кінець очищується (повертається ""), щоб не лишати застарілого.
 * Кінець, змінений вручну, не очищується.
 */
export function nextEnd({ start, currentEnd, endTouched, fromPreset }: NextEndInput): string {
  if (endTouched && !fromPreset) return currentEnd;
  return addMinutes(start, LESSON_DURATION_MIN) ?? "";
}

/** Який пункт списку підсвічено під час відкриття: поточний початок, якщо він типовий, інакше перший. */
export function initialActiveIndex(value: string): number {
  const index = (LESSON_START_PRESETS as readonly string[]).indexOf(value);
  return index >= 0 ? index : 0;
}

/** Підсвічений пункт після стрілки у відкритому списку; на краях по колу не переходить. */
export function nextActiveIndex(current: number, key: "ArrowDown" | "ArrowUp", length: number): number {
  const next = key === "ArrowDown" ? current + 1 : current - 1;
  return Math.max(0, Math.min(length - 1, next));
}
