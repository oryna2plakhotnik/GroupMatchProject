// Причини, чому «Підтвердити розклад» не підтвердив групи. Їх називає сервер у `details[].code` відповіді
// `409 GROUP_INCOMPLETE` (api.md §6); тут лише підписи кодів, власних правил повноти немає.

/** Підписи кодів прогалин; порядок ключів — порядок показу. Лекція входить до занять кожної групи, тож окремого коду не має. */
const GAP_LABELS: Record<string, string> = {
  UNRESOLVED_DUPLICATE: "нерозв’язаний дубль групи",
  UNPLACED_LESSON: "є заняття (у групі чи спільна лекція) без відомих часу, тижнів чи підтвердженого періоду",
  NO_LESSONS: "у групі немає занять",
  UNRESOLVED_RECORD: "є нерозв’язані записи розкладу, що можуть стосуватися групи",
};
const OTHER = "неповні або некоректні дані";

/**
 * Підписи причин пропущених груп без повторів, у сталому порядку. Запасна причина додається, коли сервер для
 * якоїсь групи не назвав жодного відомого коду (стара відповідь без `details`, невідомий код).
 */
export function notConfirmedReasons(skippedReasons: Readonly<Record<string, readonly string[]>>): string[] {
  const found = new Set<string>();
  let unexplained = false;
  for (const codes of Object.values(skippedReasons)) {
    const known = codes.filter((code) => code in GAP_LABELS);
    for (const code of known) found.add(code);
    if (known.length === 0) unexplained = true;
  }
  const ordered = Object.keys(GAP_LABELS)
    .filter((code) => found.has(code))
    .map((code) => GAP_LABELS[code]);
  return unexplained ? [...ordered, OTHER] : ordered;
}

/** «Не підтверджено: 2. Причини: …» (без причин — лише кількість). */
export function notConfirmedMessage(count: number, reasons: readonly string[]): string {
  return reasons.length > 0
    ? `Не підтверджено: ${count}. Причини: ${reasons.join("; ")}.`
    : `Не підтверджено: ${count}.`;
}
