import type { LessonDTO, LessonPatchIn } from "../api";
import { missingGroupIds } from "./lessonGroups";

export { missingGroupIds };

export interface GroupDeleteImpact {
  /** Практичні лише цієї групи: backend видаляє їх разом із нею (api.md, DELETE /groups). */
  removedLessons: LessonDTO[];
  /** Практичні, спільні з іншими групами: лишаються, відв'язується лише ця група. */
  keptLessons: LessonDTO[];
  /** Спільні лекції дисципліни: не видаляються. */
  sharedLectures: LessonDTO[];
}

/** Що зникне разом із групою — для тексту діалогу підтвердження. Підрахунок лише для пояснення: наслідки визначає backend. */
export function groupDeleteImpact(groupId: string, lessons: readonly LessonDTO[]): GroupDeleteImpact {
  const own = lessons.filter((l) => l.groupIds.includes(groupId));
  return {
    removedLessons: own.filter((l) => l.type === "PRACTICE" && l.groupIds.length === 1),
    keptLessons: own.filter((l) => l.type === "PRACTICE" && l.groupIds.length > 1),
    sharedLectures: own.filter((l) => l.type === "LECTURE"),
  };
}

/** Тижні для поля введення, сумісні з `parseWeeks`: [1,2,3,5] → «1-3,5». */
export function weeksToInput(weeks: readonly number[]): string {
  const parts: string[] = [];
  let start = weeks[0];
  let prev = weeks[0];
  for (const w of [...weeks.slice(1), Number.NaN]) {
    if (w === prev + 1) {
      prev = w;
      continue;
    }
    if (start !== undefined) parts.push(start === prev ? String(start) : `${start}-${prev}`);
    start = w;
    prev = w;
  }
  return parts.join(",");
}

/** Значення форми редагування: `null`/порожній рядок — студент нічого не ввів (невідоме не заповнюється припущеннями). */
export interface LessonFormValues {
  day: number | null;
  startTime: string;
  endTime: string;
  weeks: number[] | null;
  groupIds: string[];
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** PATCH із лише змінених полів: незмінене не надсилається, щоб не скидати підтвердження груп без потреби. */
export function lessonPatch(lesson: LessonDTO, next: LessonFormValues): LessonPatchIn {
  const patch: LessonPatchIn = {};
  if (next.day !== null && next.day !== lesson.day) patch.day = next.day;
  if (next.startTime !== "" && next.startTime !== lesson.startTime) patch.startTime = next.startTime;
  if (next.endTime !== "" && next.endTime !== lesson.endTime) patch.endTime = next.endTime;
  if (next.weeks !== null && !sameSet(next.weeks.map(String), (lesson.weeks ?? []).map(String))) patch.weeks = next.weeks;
  if (lesson.type === "PRACTICE" && !sameSet(next.groupIds, lesson.groupIds)) patch.groupIds = next.groupIds;
  return patch;
}
