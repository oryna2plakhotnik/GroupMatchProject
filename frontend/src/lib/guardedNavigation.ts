// Коли клік по внутрішньому посиланню має пройти через захист незбережених змін.

export interface ClickLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}

/**
 * Перехоплюємо лише звичайний лівий клік, що веде зі сторінки. Клік зі службовою клавішею чи середньою кнопкою
 * відкриває нову вкладку й поточну сторінку не покидає; оброблений клік не чіпаємо вдруге.
 */
export function shouldIntercept(event: ClickLike): boolean {
  return (
    event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.defaultPrevented
  );
}
