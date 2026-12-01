import type { GroupDTO } from "../api";

export interface DuplicateCluster {
  name: string;
  groupIds: string[];
}

/**
 * Можливі дублі однієї дисципліни: групи з однаковою назвою, які сервер позначив `UNRESOLVED_DUPLICATE`.
 * Сервер визначає, що є дублем; тут записи лише групуються за назвою для показу одного рішення на пару.
 */
export function duplicateClusters(groups: GroupDTO[], duplicateGroupIds: ReadonlySet<string>): DuplicateCluster[] {
  const byName = new Map<string, string[]>();
  for (const g of groups) {
    if (!duplicateGroupIds.has(g.id)) continue;
    byName.set(g.name, [...(byName.get(g.name) ?? []), g.id]);
  }
  return [...byName].filter(([, ids]) => ids.length > 1).map(([name, groupIds]) => ({ name, groupIds }));
}
