import type { GroupAnalysis } from "../api";
import type { Catalog } from "../components/result/catalog";
import { groupTitle } from "./disciplineCardView";

export interface AvoidanceHint {
  disciplineName: string;
  groupNames: string[];
}

/**
 * Що змінити, щоб уникнути перетину пари занять: для кожного заняття — групи його дисципліни, які цього заняття не
 * містять і які сервер позначив допустимими (`compatibility = FEASIBLE`).
 * Лише для глобальної категоризації: за локального П-1 допустимість групи відносна, тож `OverlapList` підказку не показує.
 * Спільну лекцію вибором групи не уникнути: вона є в усіх групах, тож для неї підказки немає. Нової логіки допустимості
 * немає: показуються лише групи, які вже визнав сервер. Викликати для перетинів з `isInevitable = false`.
 */
export function avoidanceHints(lessonIds: readonly string[], catalog: Catalog, groups: readonly GroupAnalysis[]): AvoidanceHint[] {
  const feasible = new Set(groups.filter((g) => g.compatibility === "FEASIBLE").map((g) => g.groupId));
  const byDiscipline = new Map<string, string[]>();
  for (const lessonId of lessonIds) {
    const lesson = catalog.lessons.find((l) => l.id === lessonId);
    if (!lesson) continue;
    const alternatives = catalog.groups.filter(
      (g) => g.disciplineId === lesson.disciplineId && !lesson.groupIds.includes(g.id) && feasible.has(g.id),
    );
    if (alternatives.length === 0) continue;
    const names = byDiscipline.get(lesson.disciplineId) ?? [];
    for (const g of alternatives) if (!names.includes(groupTitle(g.name))) names.push(groupTitle(g.name));
    byDiscipline.set(lesson.disciplineId, names);
  }
  return [...byDiscipline].map(([disciplineId, groupNames]) => ({
    disciplineName: catalog.disciplines.find((d) => d.id === disciplineId)?.name ?? "невідома дисципліна",
    groupNames,
  }));
}
