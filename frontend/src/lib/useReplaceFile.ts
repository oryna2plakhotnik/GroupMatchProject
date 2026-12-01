import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type FileDTO, type ReplacementImpactDTO } from "../api";
import { attemptReplace } from "./replaceFlow";
import { isGenerationConflict, isRevisionMismatch } from "./replacementImpact";

interface Options {
  /** Файл, який замінюють; без нього (ще нічого не завантажено) `start` і `confirm` нічого не роблять. */
  file: FileDTO | undefined;
  revision: number;
  /** Оновлення даних сесії; мутація лишається в очікуванні, доки дані не оновлено (наступний запит не зі старою ревізією). */
  onChanged: () => void | Promise<unknown>;
  onReplaced?: (chosen: File) => void;
}

interface Pending {
  chosen: File;
  impact: ReplacementImpactDTO;
}

/**
 * Заміна файлу з підтвердженням втрати правок (8.4, US-05.2). `start` — перший запит без підтвердження; якщо сервер
 * вимагає підтвердження, `pending` містить наслідки для діалогу. `confirm` повторює запит із `true` лише за явною дією.
 */
export function useReplaceFile({ file, revision, onChanged, onReplaced }: Options) {
  const [pending, setPending] = useState<Pending | null>(null);
  const mutation = useMutation({
    mutationFn: ({ chosen, accept, generation }: { chosen: File; accept: boolean; generation: number }) =>
      attemptReplace(
        {
          replace: (acceptLoss) => api.replaceFile(file?.id ?? "", chosen, generation, revision, acceptLoss),
          impact: () => api.getReplacementImpact(file?.id ?? ""),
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
      // Покоління файлу чи ревізія даних змінились: показані наслідки застаріли. Діалог закривається, дані оновлюються,
      // студент починає заміну заново (підтвердити застарілі цифри було б підтвердженням не того, що буде видалено).
      if (isGenerationConflict(error) || isRevisionMismatch(error)) setPending(null);
      await onChanged();
    },
  });

  return {
    pending,
    isPending: mutation.isPending,
    error: mutation.error,
    // Запит, що вже виконується, не дублюється й не скасовується (його вже не зупинити).
    start: (chosen: File) => {
      if (file && !mutation.isPending) mutation.mutate({ chosen, accept: false, generation: file.generation });
    },
    /** Повторює заміну з підтвердженням; `generation` береться з наслідків, показаних студентові. */
    confirm: () => {
      if (pending && !mutation.isPending)
        mutation.mutate({ chosen: pending.chosen, accept: true, generation: pending.impact.generation });
    },
    cancel: () => {
      if (mutation.isPending) return;
      setPending(null);
      mutation.reset();
    },
  };
}
