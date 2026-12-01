/** Межі кількості навчальних тижнів: мають збігатися з backend (`MIN_WEEK_COUNT`/`MAX_WEEK_COUNT` у `backend/app/domain/period.py`). */
export const MIN_WEEK_COUNT = 1;
export const MAX_WEEK_COUNT = 30;

/** Кількість тижнів із введення; `null`, якщо це не ціле число в межах. Остаточно перевіряє backend. */
export function parseWeekCount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= MIN_WEEK_COUNT && value <= MAX_WEEK_COUNT ? value : null;
}

/** Пояснення, чому введення неприйнятне, або `null`, якщо воно коректне. */
export function weekCountError(text: string): string | null {
  if (parseWeekCount(text) !== null) return null;
  const range = `Кількість тижнів — від ${MIN_WEEK_COUNT} до ${MAX_WEEK_COUNT}.`;
  return /[.,]/.test(text) ? `${range} Потрібне ціле число.` : range;
}
