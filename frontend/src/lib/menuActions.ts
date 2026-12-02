// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export interface MenuAction {
  id: string;
  label: string;
  ariaLabel?: string;
  destructive?: boolean;
  disabledReason?: string;
}

export function groupActions(_groupName: string, _disciplineName: string): MenuAction[] {
  return [];
}

export function lessonActions(_lessonLabel: string): MenuAction[] {
  return [];
}

export function disciplineActions(_options: {
  disciplineName: string;
  hasSessionSemester: boolean;
  status: string;
  canDeclareNoClasses: boolean;
  emptyPanel: boolean;
}): MenuAction[] {
  return [];
}
