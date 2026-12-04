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

/**
 * «Префікс: повідомлення» для відмови, після якої дані лишились як були (наприклад, «Файл не змінено: структуру таблиці
 * не розпізнано»): перша літера повідомлення стає малою (абревіатури на кшталт «ІНП» не чіпаємо), остання крапка
 * прибирається.
 */
export function prefixedMessage(prefix: string, message: string): string {
  const text = message.trim().replace(/\.$/, "");
  if (!text) return prefix;
  const [first = "", second = ""] = text;
  const lowerFirst = second === second.toLowerCase() ? first.toLowerCase() : first;
  return `${prefix}: ${lowerFirst}${text.slice(1)}`;
}
