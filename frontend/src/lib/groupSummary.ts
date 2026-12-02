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

// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
export function lessonsCountLabel(_n: number): string {
  return "";
}
