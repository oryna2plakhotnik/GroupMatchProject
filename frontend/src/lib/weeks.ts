/**
 * Перетворює введення тижнів на масив номерів: «1-14», «1,3,5», «1-5,7» (епік §5.4).
 * Інші позначення («чис.», «знам.») не вгадуються: повертається null.
 * Межі семестру перевіряє backend.
 */
export function parseWeeks(input: string): number[] | null {
  const text = input.replace(/\s+/g, "").replace(/[–—]/g, "-");
  if (!text) return null;
  const weeks = new Set<number>();
  for (const token of text.split(",")) {
    const range = /^(\d{1,2})-(\d{1,2})$/.exec(token);
    const single = /^(\d{1,2})$/.exec(token);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (from > to) return null;
      for (let w = from; w <= to; w += 1) weeks.add(w);
    } else if (single) {
      weeks.add(Number(single[1]));
    } else {
      return null;
    }
  }
  return [...weeks].sort((a, b) => a - b);
}

/** Стисле відображення тижнів: [1,2,3,5] → «1–3, 5». */
export function formatWeeks(weeks: number[] | null | undefined): string {
  if (!weeks || weeks.length === 0) return "тижні не вказано";
  const parts: string[] = [];
  let start = weeks[0];
  let prev = weeks[0];
  for (const w of [...weeks.slice(1), Number.NaN]) {
    if (w === prev + 1) {
      prev = w;
      continue;
    }
    parts.push(start === prev ? String(start) : `${start}–${prev}`);
    start = w;
    prev = w;
  }
  return parts.join(", ");
}
