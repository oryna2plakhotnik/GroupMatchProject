// Лічильники для /check. Лише переказують серверні значення (`GroupDTO.status`, `DisciplineDTO.dataComplete`):
// правил повноти й покриття тут немає (їх визначає backend).

/** «k з n перевірено»: перевіреною вважається група зі статусом `COMPLETE`. */
export function groupProgress(groups: readonly { status: string }[]): { verified: number; total: number } {
  return { verified: groups.filter((g) => g.status === "COMPLETE").length, total: groups.length };
}

/** «N з M повні»: дисципліни з `dataComplete`. Це не покриття аналізу: його повідомляє лише відповідь `POST /input/confirm`. */
export function disciplineProgress(disciplines: readonly { dataComplete: boolean }[]): {
  complete: number;
  total: number;
} {
  return { complete: disciplines.filter((d) => d.dataComplete).length, total: disciplines.length };
}

/** «5 занять», «1 заняття», «22 заняття»: число з правильною формою слова (1, 2–4 — «заняття», решта — «занять»). */
export function lessonsCountLabel(n: number): string {
  const last = n % 10;
  const lastTwo = n % 100;
  const few = last >= 1 && last <= 4 && !(lastTwo >= 11 && lastTwo <= 14);
  return `${n} ${few ? "заняття" : "занять"}`;
}
