// Позиція відкритого меню відносно тригера. Меню позиціюється фіксовано (`position: fixed`), щоб його не обрізав
// overflow контейнера, наприклад таблиці занять із горизонтальною прокруткою.

export interface TriggerRect {
  top: number;
  bottom: number;
  right: number;
}

export type MenuPlacement = { top: number; right: number } | { bottom: number; right: number };

const GAP = 4;
/** Оцінка висоти меню до його вимірювання: пункт із можливим поясненням у два рядки плюс внутрішні відступи. */
const ITEM_HEIGHT = 44;
const PADDING = 8;

/**
 * Під тригером; якщо знизу меню не вміщується, а зверху вміщується — над ним. Вирівнюється за правим краєм тригера.
 * Коли не вміщується ніде, лишається під тригером (сторінка прокручується).
 */
export function menuPlacement(
  rect: TriggerRect,
  viewport: { width: number; height: number },
  itemCount: number,
): MenuPlacement {
  const right = viewport.width - rect.right;
  const height = itemCount * ITEM_HEIGHT + PADDING;
  const fitsBelow = rect.bottom + GAP + height <= viewport.height;
  const fitsAbove = rect.top - GAP - height >= 0;
  if (!fitsBelow && fitsAbove) return { bottom: viewport.height - rect.top + GAP, right };
  return { top: rect.bottom + GAP, right };
}
