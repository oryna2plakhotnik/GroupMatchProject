/** Прямокутник поля у координатах вікна браузера (`getBoundingClientRect`). */
export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

export type ListboxPlacement =
  | { side: "down"; top: number; left: number; width: number; maxHeight: number }
  | { side: "up"; bottom: number; left: number; width: number; maxHeight: number };

const GAP = 4;
const MARGIN = 8;
const MIN_HEIGHT = 80;

/**
 * Місце для списку пунктів поверх сторінки чи модального вікна (position: fixed від поля): під полем, а якщо там
 * тісно й зверху просторіше — над полем. Висота обмежується доступним місцем (список тоді прокручується).
 */
export function placeListbox(anchor: AnchorRect, viewportHeight: number, contentHeight: number): ListboxPlacement {
  const below = viewportHeight - anchor.bottom - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  const up = contentHeight > below && above > below;
  const room = up ? above : below;
  // Не нижче за кілька пунктів, але й не вище за вікно з відступами (поле може стояти впритул до краю низького вікна).
  const maxHeight = Math.min(viewportHeight - 2 * MARGIN, Math.max(MIN_HEIGHT, Math.min(contentHeight, room)));
  return up
    ? { side: "up", bottom: viewportHeight - anchor.top + GAP, left: anchor.left, width: anchor.width, maxHeight }
    : { side: "down", top: anchor.bottom + GAP, left: anchor.left, width: anchor.width, maxHeight };
}
