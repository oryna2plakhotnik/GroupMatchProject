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

/**
 * Позначені дублі плюс усі імпортовані групи тієї самої дисципліни з тією самою назвою: рішення має охопити
 * весь кластер. Інакше група, додана новим розкладом після рішення, лишилася б позначеною без кнопок, а рішення для
 * всього кластера не можна було б надіслати, бо решта вже не позначена. Сервер лишається джерелом істини:
 * він відхилить рішення, якщо записи не є кандидатами в один дубль.
 */
export function withClusterPeers(groups: GroupDTO[], duplicateGroupIds: ReadonlySet<string>): Set<string> {
  const flaggedNames = new Set(groups.filter((g) => duplicateGroupIds.has(g.id)).map((g) => g.name));
  const result = new Set(duplicateGroupIds);
  for (const g of groups) {
    if (flaggedNames.has(g.name) && g.provenance.sources.length > 0) result.add(g.id);
  }
  return result;
}
