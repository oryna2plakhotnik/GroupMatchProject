/**
 * Вибрані групи, які ще є в картці дисципліни. Щойно додана група може не встигнути з'явитись після оновлення,
 * а раніше вибрану могли видалити: у запит заняття посилання на неіснуючу групу не потрапляє (backend відповів би 422).
 */
export function existingGroupIds(selected: readonly string[], groups: readonly { id: string }[]): string[] {
  return selected.filter((id) => groups.some((g) => g.id === id));
}

/** Вибрані групи, яких уже немає в картці (їх видалили): форма каже про це, а не пропускає мовчки. */
export function missingGroupIds(selected: readonly string[], groups: readonly { id: string }[]): string[] {
  return selected.filter((id) => !groups.some((g) => g.id === id));
}
