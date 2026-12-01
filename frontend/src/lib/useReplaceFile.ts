import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type FileDTO, type ReplacementImpactDTO } from "../api";
import { attemptReplace } from "./replaceFlow";
import { isGenerationConflict } from "./replacementImpact";

interface Options {
  file: FileDTO;
  revision: number;
  /** Оновлення даних сесії; мутація лишається в очікуванні, доки дані не оновлено (наступний запит не зі старою ревізією). */
  onChanged: () => void | Promise<unknown>;
  onReplaced?: (chosen: File) => void;
  /** Запит завершено (успіх, діалог підтвердження чи помилка): наприклад, скинути поле вибору файлу. */
  onSettled?: () => void;
}

interface Pending {
  chosen: File;
  impact: ReplacementImpactDTO;
}

/**
 * Заміна файлу з підтвердженням втрати правок (8.4, US-05.2). `start` — перший запит без підтвердження; якщо сервер
 * вимагає підтвердження, `pending` містить наслідки для діалогу. `confirm` повторює запит із `true` лише за явною дією.
 */
export function useReplaceFile({ file, revision, onChanged, onReplaced, onSettled }: Options) {
  const [pending, setPending] = useState<Pending | null>(null);
  const mutation = useMutation({
    mutationFn: ({ chosen, accept, generation }: { chosen: File; accept: boolean; generation: number }) =>
      attemptReplace(
        {
          replace: (acceptLoss) => api.replaceFile(file.id, chosen, generation, revision, acceptLoss),
          impact: () => api.getReplacementImpact(file.id),
        },
        accept,
      ),
    onSuccess: async (outcome, vars) => {
      if (outcome.kind === "CONFIRM") {
        setPending({ chosen: vars.chosen, impact: outcome.impact });
        return;
      }
      setPending(null);
      onReplaced?.(vars.chosen);
      await onChanged();
    },
    onError: async (error) => {
      // Покоління файлу змінилось: наслідки застаріли, діалог закривається, дані оновлюються.
      if (isGenerationConflict(error)) setPending(null);
      await onChanged();
    },
    onSettled: () => onSettled?.(),
  });

  return {
    pending,
    isPending: mutation.isPending,
    error: mutation.error,
    start: (chosen: File) => mutation.mutate({ chosen, accept: false, generation: file.generation }),
    /** Повторює заміну з підтвердженням; `generation` береться з наслідків, показаних студентові. */
    confirm: () => {
      if (pending) mutation.mutate({ chosen: pending.chosen, accept: true, generation: pending.impact.generation });
    },
    cancel: () => {
      setPending(null);
      mutation.reset();
    },
  };
}
