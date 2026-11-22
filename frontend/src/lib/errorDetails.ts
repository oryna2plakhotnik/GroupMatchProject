/**
 * Зводить однакові повідомлення до одного, зберігаючи порядок першої появи й перший запис із групи.
 * Backend повертає окрему помилку на кожне невалідне значення (наприклад, `/weeks/2`, `/weeks/3`, …
 * з однаковим текстом): користувачу кожен текст показується один раз.
 */
export function uniqueByMessage<T extends { message: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.message)) return false;
    seen.add(item.message);
    return true;
  });
}
