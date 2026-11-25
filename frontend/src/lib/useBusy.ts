import { useIsMutating } from "@tanstack/react-query";

/**
 * Чи виконується зараз будь-яка мутація (запит або наступне оновлення даних сесії).
 * Кнопки й поля змін блокуються спільно: наступний запит не має піти зі застарілою `inputRevision` (412).
 */
export function useBusy(): boolean {
  return useIsMutating() > 0;
}
