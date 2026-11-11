import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError, LOST_SESSION_CODES, sessionStore } from "../api";

/**
 * Спільне завантаження вхідних даних сесії для кроків «Додавання» і «Перевірка».
 * Дані й ревізія беруться лише з сервера (frontend-кеш не є джерелом істини); якщо сесію втрачено,
 * секрет очищається й користувача повернено на старт з поясненням.
 */
export function useInput() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessionId = sessionStore.get();
  const input = useQuery({ queryKey: ["input", sessionId], queryFn: api.getInput, enabled: Boolean(sessionId), retry: false });

  useEffect(() => {
    if (input.error instanceof ApiError && LOST_SESSION_CODES.includes(input.error.code ?? "")) {
      sessionStore.clear();
      navigate("/", { replace: true, state: { lost: input.error.message } });
    }
  }, [input.error, navigate]);

  // Після будь-якої мутації (успішної чи ні) перечитуємо вхід: ревізія й дані беруться лише з сервера.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["input", sessionId] });

  return { sessionId, input, refresh };
}
