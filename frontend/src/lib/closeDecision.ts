// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export interface CloseInput {
  dirty: boolean;
  createdGroups: number;
  busy: boolean;
}

export type CloseDecision =
  | { kind: "close" }
  | { kind: "blocked" }
  | { kind: "confirm"; title: string; message: string; createdGroupNotice: string | null };

export function createdGroupsNotice(_count: number): string {
  return "";
}

export function closeDecision(_input: CloseInput): CloseDecision {
  return { kind: "blocked" };
}
