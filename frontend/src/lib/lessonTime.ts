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
