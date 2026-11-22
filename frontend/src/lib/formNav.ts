/**
 * Порядок полів форми ручного додавання заняття (`LessonForm`). Enter у полі переводить фокус до наступного
 * елемента, а надсилає форму лише кнопка «Додати заняття» (останній елемент): щоб заняття, яке поки не можна
 * скасувати, не додавалось випадково під час введення викладача чи аудиторії.
 */
export const LESSON_FIELD_ORDER = ["day", "start", "end", "weeks", "room", "teacher", "submit"] as const;

/**
 * Назва елемента, на який переходить фокус після Enter у `currentName`. `null` — Enter не перехоплюємо:
 * елемент поза порядком (посилання, чекбокси, кнопки груп) або він останній (кнопка надсилання).
 */
export function nextFocusName(order: readonly string[], currentName: string): string | null {
  const index = order.indexOf(currentName);
  if (index < 0 || index === order.length - 1) return null;
  return order[index + 1];
}
