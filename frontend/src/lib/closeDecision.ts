// Що робити, коли студент намагається закрити форму (Esc, ×, «Скасувати», клік по фону) чи піти зі сторінки.
// Дані не втрачаються мовчки, але й обмежень більше, ніж потрібно, немає: чиста форма закривається одразу.

export interface CloseInput {
  /** Введені дані відрізняються від початкових. */
  dirty: boolean;
  /** Скільки груп створено в цій формі: вони вже на сервері й лишаться, хоч би що студент зробив із чернеткою. */
  createdGroups: number;
  /** Триває зміна даних: закрити не можна, запит усе одно виконається. */
  busy: boolean;
}

export type CloseDecision =
  | { kind: "close" }
  | { kind: "blocked" }
  | { kind: "confirm"; title: string; message: string; createdGroupNotice: string | null };

/** Група створюється окремим запитом, тож скасування чернетки заняття її не скасовує. Відкату діалог не обіцяє. */
export function createdGroupsNotice(count: number): string {
  return count === 1
    ? "Групу уже збережено на сервері, вона залишиться без занять. Заняття можна додати пізніше, а зайву групу — видалити."
    : `Групи (${count}) уже збережено на сервері, вони залишаться без занять. Заняття можна додати пізніше, а зайві групи — видалити.`;
}

export function closeDecision({ dirty, createdGroups, busy }: CloseInput): CloseDecision {
  if (busy) return { kind: "blocked" };
  if (!dirty && createdGroups === 0) return { kind: "close" };
  const createdGroupNotice = createdGroups > 0 ? createdGroupsNotice(createdGroups) : null;
  if (dirty) {
    return {
      kind: "confirm",
      title: "Скасувати незбережені зміни?",
      message: "Введені дані не буде збережено.",
      createdGroupNotice,
    };
  }
  return { kind: "confirm", title: "Закрити без додавання заняття?", message: "Заняття не додано.", createdGroupNotice };
}
