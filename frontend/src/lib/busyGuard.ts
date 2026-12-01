/**
 * Обробник submit форми: нативний submit завжди скасовується, а дія запускається лише коли немає активної мутації.
 * `aria-disabled` на кнопці не блокує Enter у полі форми, тому гарантію «запит не піде зі старою ревізією» дає цей
 * захист в обробнику (рев'ю PR #191). Повертає, чи дію запущено.
 */
export function submitUnlessBusy(busy: boolean, event: { preventDefault(): void }, run: () => void): boolean {
  event.preventDefault();
  if (busy) return false;
  run();
  return true;
}
