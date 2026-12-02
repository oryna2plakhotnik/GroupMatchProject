// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.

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
  filesLabel: string | null;
  hint: string | null;
  confirmed: boolean;
}

export function filesNotProcessedLabel(_count: number): string | null {
  return null;
}

export function bottomBarView(_input: BarInput): BarView {
  return { runLabel: "", completeness: "", filesLabel: null, hint: null, confirmed: false };
}
