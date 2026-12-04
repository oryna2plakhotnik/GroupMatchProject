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
 * Коди відмов `PUT /files/{id}`, після яких `api.md` гарантує, що чинний файл, generation, правки й результат не
 * змінені (невдалий кандидат, дубль, конфлікт generation, непідтверджена втрата правок). Для решти відмов
 * (сесія, сервер, БД) такої гарантії в контракті немає, тож «Файл не змінено» для них не пишемо.
 */
export const FILE_UNCHANGED_CODES: ReadonlySet<string> = new Set([
  "PAYLOAD_TOO_LARGE",
  "UNSUPPORTED_FILE_FORMAT",
  "PDF_TEXT_LAYER_MISSING",
  "FILE_PARSE_FAILED",
  "FILE_PERIOD_MISMATCH",
  "IMPORT_LIMIT_EXCEEDED",
  "VALIDATION_FAILED",
  "FILE_GENERATION_CONFLICT",
  "REPLACEMENT_CONFIRMATION_REQUIRED",
]);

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

/**
 * Підписи помилок ІНП за структурованим кодом: серверний текст `FILE_PARSE_FAILED` спільний для ІНП і розкладів
 * («Структуру таблиці не розпізнано»), а в картці ІНП доречніше назвати документ. Текст сервера не розбирається.
 */
export const INP_ERROR_TEXTS: Readonly<Record<string, string>> = {
  FILE_PARSE_FAILED: "Структуру ІНП не розпізнано.",
};

export const inpErrorMessage = (code: string | undefined, serverMessage: string): string =>
  (code && INP_ERROR_TEXTS[code]) || serverMessage;
