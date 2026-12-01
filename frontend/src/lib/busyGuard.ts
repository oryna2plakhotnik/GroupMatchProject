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

/**
 * Обгортка обробника: під час активної мутації нічого не робить. Для «Скасувати»/підтвердження діалогу заміни:
 * запит, що вже в дорозі, зупинити не можна, тож діалог не закривається й не повторюється, доки він триває.
 */
export function whenIdle<A extends unknown[]>(busy: boolean, run: (...args: A) => void): (...args: A) => void {
  return (...args: A) => {
    if (!busy) run(...args);
  };
}
