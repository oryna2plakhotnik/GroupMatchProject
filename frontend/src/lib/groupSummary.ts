// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export function groupProgress(_groups: readonly { status: string }[]): { verified: number; total: number } {
  return { verified: 0, total: 0 };
}

export function disciplineProgress(_disciplines: readonly { dataComplete: boolean }[]): {
  complete: number;
  total: number;
} {
  return { complete: 0, total: 0 };
}
