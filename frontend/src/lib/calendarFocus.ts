import type { LessonDTO } from "../api";

/**
 * Підсвічення за кліком: по занятті календаря — його група (групи спільної лекції), по картці дисципліни справа —
 * усі групи дисципліни. Підсвічується і календар, і картка дисципліни. Локальний стан, без запитів.
 */
export interface Focus {
  /** Що підсвічено: id заняття або `discipline:<id>` для картки дисципліни; за ним клік повторно знімає підсвічення. */
  key: string;
  disciplineId: string;
  groupIds: string[];
}

/** Клік по занятті: те саме заняття знімає підсвічення, інше — переносить. Окремих кнопок скидання немає. */
export function toggleFocus(current: Focus | null, lesson: LessonDTO): Focus | null {
  if (current?.key === lesson.id) return null;
  return { key: lesson.id, disciplineId: lesson.disciplineId, groupIds: [...lesson.groupIds] };
}

/** Клік по картці дисципліни: підсвічує всі її групи в календарі; повторний клік по тій самій картці знімає. */
export function toggleDisciplineFocus(current: Focus | null, disciplineId: string, groupIds: readonly string[]): Focus | null {
  const key = `discipline:${disciplineId}`;
  if (current?.key === key) return null;
  return { key, disciplineId, groupIds: [...groupIds] };
}

/** Позначка на цілях підсвічення (заняття календаря, картка дисципліни): клік по них сам керує підсвіченням. */
export const FOCUS_TARGET_ATTR = "data-focus-target";

/**
 * Чи скидає клік по цій цілі підсвічення: так, якщо це не ціль підсвічення, не кнопка й не посилання. Клік по кнопці
 * (збереження звіту, перемикач тижня) підсвічення не скидає (рев'ю PR #201 №10).
 */
export function clearsFocus(target: { closest?: (selector: string) => unknown } | null): boolean {
  return !target?.closest?.(`[${FOCUS_TARGET_ATTR}]`) && !target?.closest?.("button, a");
}
