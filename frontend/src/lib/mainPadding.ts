/**
 * Вертикальний відступ контенту `main`. На старті верх менший: мітка «4 кроки» стоїть ближче до хедера (≈14 px на
 * вузьких і ≈28 px на широких екранах замість 24 / 32 px); на решті сторінок відступ звичайний.
 */
export function mainPadding(onStart: boolean): string {
  return onStart ? "pt-3.5 pb-6 md:pt-7 md:pb-8" : "py-6 md:py-8";
}
