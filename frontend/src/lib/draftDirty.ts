// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export interface LessonDraft {
  type: string;
  groupIds: readonly string[];
  day: number | null;
  startTime: string;
  endTime: string;
  weeksText: string;
  room: string;
  teacher: string;
  groupName: string;
}

export function lessonDraftDirty(_initial: LessonDraft, _current: LessonDraft): boolean {
  return false;
}

export function addDisciplineDirty(_draft: { name: string; type: string | null; confirmed: boolean }): boolean {
  return false;
}

export function groupRenameDirty(_initialName: string, _name: string): boolean {
  return false;
}

export function weekCountDirty(_initial: number, _text: string): boolean {
  return false;
}
