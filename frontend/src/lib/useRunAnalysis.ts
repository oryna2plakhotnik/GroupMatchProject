import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, fetchHealth, sessionStore, type AnalysisScope } from "../api";
import type { RunErrorView } from "./analysisView";
import { runAnalysisFlow, type RunPhase } from "./runAnalysis";

/**
 * Запуск аналізу лише за явною дією (`run`): жодних запитів під час монтування чи перезавантаження.
 * Кеш `["analysis", sessionId]` — лише знімок відповіді сервера, не джерело істини.
 */
export function useRunAnalysis() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const sessionId = sessionStore.get();
  const [phase, setPhase] = useState<RunPhase>("RUNNING");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<RunErrorView | null>(null);
  const startedAt = useRef<number | null>(null);

  const mutation = useMutation({
    retry: false,
    mutationFn: ({ scope, revision }: { scope: AnalysisScope; revision: number }) => {
      setError(null);
      setPhase("STARTING");
      startedAt.current = null;
      return runAnalysisFlow(scope, revision, {
        health: fetchHealth,
        run: api.runAnalysis,
        fetchAnalysis: api.getAnalysis,
        onPhase: (p) => {
          setPhase(p);
          // Лічильник стартує лише разом із POST (§6.2).
          if (p === "RUNNING") startedAt.current = Date.now();
        },
      });
    },
    onSuccess: (outcome) => {
      if (outcome.kind === "RESULT") {
        // Не кладемо в кеш підроблений конверт. `invalidateQueries` тут не годиться: `/check` не тримає активного запиту
        // `["analysis"]`, тож старий запис лишився б у кеші й `/result` показала б його (або редирект через іншу ревізію).
        // Видалення змушує `/result` показати «Завантажуємо…» і прочитати запис із сервера (рев'ю PR #178).
        queryClient.removeQueries({ queryKey: ["analysis", sessionId] });
        void queryClient.invalidateQueries({ queryKey: ["input", sessionId] });
        navigate("/result");
        return;
      }
      setError(outcome.view);
      if (outcome.view.action === "SESSION_LOST") {
        sessionStore.clear();
        navigate("/", { replace: true, state: { lost: outcome.view.message } });
      }
      // Дані змінилися: перечитуємо їх, але аналіз автоматично не повторюємо.
      if (outcome.view.action === "REFETCH_INPUT") void queryClient.invalidateQueries({ queryKey: ["input", sessionId] });
    },
  });

  const busy = mutation.isPending;
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => {
      if (startedAt.current !== null) setElapsed(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 1000);
    return () => {
      clearInterval(id);
      setElapsed(0);
    };
  }, [busy]);

  return {
    run: (scope: AnalysisScope, revision: number) => mutation.mutate({ scope, revision }),
    busy,
    phase,
    elapsedSeconds: elapsed,
    error,
    clearError: () => setError(null),
  };
}
