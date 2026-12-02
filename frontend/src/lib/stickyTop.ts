/** Базовий відступ закріпленого блока від верху екрана й запас знизу, px. */
export const STICKY_OFFSET = 24;

/**
 * `top` для `position: sticky`. Якщо вміст вміщується між `topOffset` і низом екрана — стоїть на `topOffset`. Якщо вищий —
 * верх зсувається вгору настільки, щоб нижній край вмісту лишався на екрані (із запасом `bottomGap`): інакше нижню
 * частину (наприклад, відкриту картку заняття) було б не видно, поки закріплення діє, а внутрішньої прокрутки блок не має.
 * `topOffset` більший за базовий, коли над блоком уже закріплена інша шапка.
 */
export function stickyTop(
  viewportHeight: number,
  contentHeight: number,
  topOffset = STICKY_OFFSET,
  bottomGap = STICKY_OFFSET,
): number {
  return Math.min(topOffset, viewportHeight - contentHeight - bottomGap);
}
