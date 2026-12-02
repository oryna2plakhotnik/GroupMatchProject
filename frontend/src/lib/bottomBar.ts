// Нижня панель /check: підписи й підказки з серверних значень (`planListConfirmed`, `readiness`) і лічильників.
// «Повні: N з M» — повнота (`dataComplete`), а не покриття аналізу: покриття повідомляє лише відповідь
// `POST /input/confirm`, тож клієнт його не обчислює.

export interface BarInput {
  planListConfirmed: boolean;
  readiness: string;
  complete: number;
  total: number;
  failedFiles: number;
}

export interface BarView {
  runLabel: string;
  completeness: string;
  /** «N файлів не опрацьовано»; `null`, коли таких немає. */
  filesLabel: string | null;
  /** Підказка біля кнопки запуску; `null`, коли її немає. */
  hint: string | null;
  confirmed: boolean;
}

/** «1 файл», «2–4 файли», «5+ файлів» не опрацьовано. */
export function filesNotProcessedLabel(count: number): string | null {
  if (count <= 0) return null;
  const last = count % 10;
  const lastTwo = count % 100;
  const word =
    last === 1 && lastTwo !== 11 ? "файл" : last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? "файли" : "файлів";
  return `${count} ${word} не опрацьовано`;
}

export function bottomBarView({ planListConfirmed, readiness, complete, total, failedFiles }: BarInput): BarView {
  const full = readiness === "FULL";
  let hint: string | null = null;
  if (!planListConfirmed) hint = "Підтвердьте перелік дисциплін, щоб запустити аналіз.";
  else if (!full) hint = "Дані неповні: аналіз буде частковим і стосуватиметься лише перевіреної частини.";
  return {
    // Часткового аналізу без дисциплін немає: для EMPTY підпис звичайний (кнопка й так неактивна).
    runLabel: full || readiness === "EMPTY" ? "Запустити аналіз" : "Запустити частковий аналіз",
    completeness: total === 0 ? "Дисциплін ще немає" : `Повні: ${complete} з ${total}`,
    filesLabel: filesNotProcessedLabel(failedFiles),
    hint,
    confirmed: planListConfirmed,
  };
}
