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
  /** Підтверджений перелік із неповними даними: `completeness` подається міткою, а не простим лічильником. */
  partial: boolean;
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
  const partial = planListConfirmed && !full && total > 0;
  let hint: string | null = null;
  if (!planListConfirmed) hint = "Підтвердьте перелік дисциплін, щоб запустити аналіз.";
  else if (!full) hint = "Аналіз буде частковим і стосуватиметься лише перевіреної частини.";
  return {
    // Часткового аналізу без дисциплін немає: для EMPTY підпис звичайний (кнопка й так неактивна).
    runLabel: full || readiness === "EMPTY" ? "Запустити аналіз" : "Запустити частковий аналіз",
    // Це лічильник `dataComplete`, а не покриття аналізу, тому мітка каже «дані», а не «покриття».
    completeness:
      total === 0
        ? "Дисциплін ще немає"
        : partial
          ? `Часткові дані (${complete} з ${total} повні)`
          : `Повні: ${complete} з ${total}`,
    partial,
    filesLabel: filesNotProcessedLabel(failedFiles),
    hint,
    confirmed: planListConfirmed,
  };
}
