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

export type EnterAction = { type: "focus"; name: string } | { type: "block" };

/**
 * Що робити з Enter у формі заняття; `null` — не втручатися.
 * - Enter уже оброблено (вибір пункту списку, додавання групи) або йде введення через IME: не втручаємось.
 * - Чекбокси груп і радіо типу заняття: Enter у браузерах надсилає форму, тому неявне надсилання блокуємо.
 * - Поле з порядку `LESSON_FIELD_ORDER`: фокус переходить до наступного елемента; кнопка надсилання й елементи поза порядком не перехоплюються.
 */
export function enterAction(input: {
  key: string;
  defaultPrevented: boolean;
  composing: boolean;
  /** Назва елемента в порядку полів (id без префікса) або `null` для елементів поза порядком. */
  name: string | null;
  /** Значення `type` для `<input>`, інакше `null`. */
  inputType: string | null;
}): EnterAction | null {
  if (input.key !== "Enter" || input.defaultPrevented || input.composing) return null;
  if (input.inputType === "checkbox" || input.inputType === "radio") return { type: "block" };
  if (input.name === null) return null;
  const next = nextFocusName(LESSON_FIELD_ORDER, input.name);
  return next ? { type: "focus", name: next } : null;
}
