import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError, LOST_SESSION_CODES, sessionStore } from "../api";

/** Поточний результат аналізу з сервера (`GET /analysis`); без автоопитування. Перезавантаження відновлює його без нового запуску. */
export function useAnalysis() {
  const navigate = useNavigate();
  const sessionId = sessionStore.get();
  const analysis = useQuery({
    queryKey: ["analysis", sessionId],
    queryFn: api.getAnalysis,
    enabled: Boolean(sessionId),
    retry: false,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (analysis.error instanceof ApiError && LOST_SESSION_CODES.includes(analysis.error.code ?? "")) {
      sessionStore.clear();
      navigate("/", { replace: true, state: { lost: analysis.error.message } });
    }
  }, [analysis.error, navigate]);

  return { sessionId, analysis };
}
