import { useQueryClient } from "@tanstack/react-query";

/** Після правки даних backend скидає результат: кеш аналізу не показує застарілих категорій (епік 8 §6.5). */
export function useInvalidateAnalysis(): () => void {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: ["analysis"] });
}
