// «Брудність» чернеток форм: чи відрізняється введене від початкового знімка. Знімок береться при відкритті форми,
// а не з актуальних даних: після оновлення даних форма не стає «брудною» сама.

export interface LessonDraft {
  type: string;
  groupIds: readonly string[];
  day: number | null;
  startTime: string;
  endTime: string;
  weeksText: string;
  room: string;
  teacher: string;
  /** Назва нової групи, яку ще не створено. */
  groupName: string;
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

export function lessonDraftDirty(initial: LessonDraft, current: LessonDraft): boolean {
  return (
    initial.type !== current.type ||
    initial.day !== current.day ||
    initial.startTime !== current.startTime ||
    initial.endTime !== current.endTime ||
    initial.weeksText.trim() !== current.weeksText.trim() ||
    initial.room.trim() !== current.room.trim() ||
    initial.teacher.trim() !== current.teacher.trim() ||
    !sameSet(initial.groupIds, current.groupIds) ||
    current.groupName.trim() !== ""
  );
}

export function addDisciplineDirty(draft: { name: string; type: string | null; confirmed: boolean }): boolean {
  return draft.name.trim() !== "" || draft.type !== null || draft.confirmed;
}

export function groupRenameDirty(initialName: string, name: string): boolean {
  return name.trim() !== initialName;
}

export function weekCountDirty(initial: number, text: string): boolean {
  return text !== String(initial);
}
