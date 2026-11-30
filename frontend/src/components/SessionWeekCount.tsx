import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { api, type PeriodDTO } from "../api";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import ErrorNote from "./ErrorNote";

const MIN_WEEKS = 1;
const MAX_WEEKS = 30;

interface Props {
  period: PeriodDTO;
  revision: number;
  /** Оновлення даних сесії; мутація лишається в очікуванні, доки дані не оновлено (наступний запит не зі старою ревізією). */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Кількість навчальних тижнів сесії (2.5, `PATCH /session`). Семестр не змінюється. Межі 1–30 і наслідки
 * (`effectiveWeekCount` не нижче тижнів наявних занять) визначає backend; клієнт лише підказує.
 */
export default function SessionWeekCount({ period, revision, onChanged }: Props) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [text, setText] = useState(String(period.weekCount));
  const busy = useBusy();
  const mutation = useMutation({
    mutationFn: (weekCount: number) => api.patchSession(weekCount, revision),
    onSuccess: async () => {
      // Backend скинув результат аналізу: кеш не показує застарілих категорій.
      void queryClient.invalidateQueries({ queryKey: ["analysis"] });
      await onChanged();
    },
    onError: onChanged,
  });

  const parsed = Number(text);
  const valid = /^\d{1,2}$/.test(text.trim()) && parsed >= MIN_WEEKS && parsed <= MAX_WEEKS;
  const blocked = busy || mutation.isPending;

  function save() {
    if (blocked || !valid || parsed === period.weekCount) return;
    mutation.mutate(parsed);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <Field label="Кількість тижнів" htmlFor={`${uid}-weeks`}>
          <Input
            id={`${uid}-weeks`}
            type="number"
            inputMode="numeric"
            min={MIN_WEEKS}
            max={MAX_WEEKS}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
            className="!w-[96px]"
          />
        </Field>
        <Button
          size="sm"
          variant="secondary"
          loading={mutation.isPending}
          aria-disabled={blocked || undefined}
          onClick={save}
        >
          Зберегти
        </Button>
      </div>
      {period.effectiveWeekCount > period.weekCount && (
        <p className="text-small text-muted">
          Ручні заняття сягають {period.effectiveWeekCount}-го тижня: календар показує їх попри меншу кількість
          навчальних тижнів.
        </p>
      )}
      <ErrorNote error={mutation.error} />
    </div>
  );
}
