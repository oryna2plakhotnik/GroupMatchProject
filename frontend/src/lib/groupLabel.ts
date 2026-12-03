import type { GroupDTO } from "../api";

/**
 * Назва групи для показу. Групи тієї самої дисципліни з однаковою назвою сервер розрізняє в `displayName`
 * («1 (Розклад 2)»), тож у календарі, перетинах, списках і звіті показуємо саме її. `name` лишається назвою з файлу:
 * за нею працюють рішення щодо дублів і перейменування. Без `displayName` (старі дані) — `name`.
 */
export const groupLabel = (group: Pick<GroupDTO, "name"> & { displayName?: string }): string =>
  group.displayName || group.name;
