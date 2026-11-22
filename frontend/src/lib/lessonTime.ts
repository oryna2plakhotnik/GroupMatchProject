/**
 * Типові початки пар і тривалість стандартної пари: стандартний час занять в НаУКМА
 * (джерело й пояснення — docs/epics/08-data-corrections.md §6.7). UI-підказка; правила часу перевіряє backend.
 */
export const LESSON_START_PRESETS = ["08:30", "10:00", "11:40", "13:30", "15:00", "16:30", "18:00"] as const;

export const LESSON_DURATION_MIN = 80;

/** Шаблон коректного 24-годинного часу «ГГ:ХХ» (для атрибута `pattern` текстового поля). */
export const TIME_PATTERN = "([01][0-9]|2[0-3]):[0-5][0-9]";

const TIME_RE = new RegExp(`^${TIME_PATTERN}$`);

/** Чи є рядок коректним 24-годинним часом «ГГ:ХХ» (години 00–23, хвилини 00–59, по дві цифри). */
export function isValidTime(time: string): boolean {
  return TIME_RE.test(time);
}

/**
 * Маска текстового поля часу «ГГ:ХХ»: лишає цифри (не більше чотирьох) і ставить двокрапку після другої.
 * Однозначну годину з двокрапкою («8:30») доповнює нулем. Значення не перевіряє: неповний час під час введення — норма.
 */
export function formatTimeInput(raw: string): string {
  const padded = /^\d:/.test(raw) ? `0${raw}` : raw;
  const digits = padded.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

/**
 * Додає хвилини до часу «HH:MM». Повертає null, якщо час некоректний
 * або результат виходить за межі доби (після 23:59).
 */
export function addMinutes(time: string, minutes: number): string | null {
  if (!isValidTime(time)) return null;
  const hours = Number(time.slice(0, 2));
  const mins = Number(time.slice(3));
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

/**
 * Кінець і ознака «змінено вручну» після зміни початку (специфікація §6.7).
 * Вибір пункту зі списку перезаписує кінець і знову вмикає автопідстановку (`endTouched = false`).
 */
export function nextEndState(input: NextEndInput): { endTime: string; endTouched: boolean } {
  return { endTime: nextEnd(input), endTouched: input.fromPreset ? false : input.endTouched };
}

export type ComboboxAction =
  | { type: "open" }
  | { type: "close" }
  | { type: "pick"; index: number }
  | { type: "move"; index: number };

/**
 * Дія клавіатури для поля зі списком типових початків (специфікація §6.7). `null` — клавішу не перехоплюємо.
 * Закритий список відкриває стрілка вниз; відкритий — стрілки рухають підсвічування, Enter підтверджує, Esc закриває.
 */
export function comboboxKeyAction(input: {
  open: boolean;
  key: string;
  active: number;
  length: number;
}): ComboboxAction | null {
  const { open, key, active, length } = input;
  if (!open) return key === "ArrowDown" ? { type: "open" } : null;
  if (key === "Escape") return { type: "close" };
  if (key === "Enter") return { type: "pick", index: active };
  if (key === "ArrowDown" || key === "ArrowUp") return { type: "move", index: nextActiveIndex(active, key, length) };
  return null;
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
