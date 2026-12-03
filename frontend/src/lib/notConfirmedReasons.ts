import type { GroupDTO, LessonDTO } from "../api";
import { hasIncompleteData } from "./lessonCompleteness";

const DUPLICATE = "нерозв’язаний дубль групи";
const PRACTICE = "у групі є заняття з неповними даними";
const LECTURE = "спільна лекція має неповні дані";
const OTHER = "неповні або некоректні дані";

/**
 * Чому «Підтвердити розклад» не підтвердив групи (сервер відхилив їх як `409 GROUP_INCOMPLETE`). Причини беруться з
 * даних, які вже віддав сервер: нерозвʼязаний дубль групи (`issues`), причини `UNPLACED` її занять і спільних лекцій;
 * власних правил повноти тут немає. Порядок сталий: дубль, практичні заняття, лекція; без повторів. Запасна причина
 * показується, лише коли жодної з названих не видно (немає занять, нерозвʼязані записи).
 */
export function notConfirmedReasons(options: {
  groups: readonly GroupDTO[];
  lessons: readonly LessonDTO[];
  skippedGroupIds: readonly string[];
  duplicateGroupIds: ReadonlySet<string>;
}): string[] {
  const skipped = new Set(options.skippedGroupIds);
  const byId = new Map(options.lessons.map((l) => [l.id, l]));
  // Спільна лекція обовʼязкова для кожної групи дисципліни, тож її неповнота стосується всіх груп.
  const lectureIncomplete = options.lessons.some((l) => l.type === "LECTURE" && hasIncompleteData(l));
  const found = new Set<string>();
  let unexplained = false;
  for (const group of options.groups) {
    if (!skipped.has(group.id)) continue;
    const own = group.lessonIds.map((id) => byId.get(id)).filter((l): l is LessonDTO => l !== undefined);
    const groupReasons = [
      options.duplicateGroupIds.has(group.id) && DUPLICATE,
      own.some((l) => l.type !== "LECTURE" && hasIncompleteData(l)) && PRACTICE,
      lectureIncomplete && LECTURE,
    ].filter((r): r is string => typeof r === "string");
    for (const reason of groupReasons) found.add(reason);
    if (groupReasons.length === 0) unexplained = true;
  }
  const ordered = [DUPLICATE, PRACTICE, LECTURE].filter((r) => found.has(r));
  return unexplained && ordered.length === 0 ? [OTHER] : unexplained ? [...ordered, OTHER] : ordered;
}

/** «Не підтверджено: 2. Причини: …» (без причин — лише кількість). */
export function notConfirmedMessage(count: number, reasons: readonly string[]): string {
  return reasons.length > 0
    ? `Не підтверджено: ${count}. Причини: ${reasons.join("; ")}.`
    : `Не підтверджено: ${count}.`;
}
