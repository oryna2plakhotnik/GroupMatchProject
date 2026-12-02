import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { api, type PeriodDTO } from "../api";
import { weekCountDirty } from "../lib/draftDirty";
import { useBusy } from "../lib/useBusy";
import { parseWeekCount, weekCountError, MAX_WEEK_COUNT, MIN_WEEK_COUNT } from "../lib/weekCount";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import { useDirtyForm } from "./DirtyFormsProvider";
import ErrorNote from "./ErrorNote";

interface Props {
  period: PeriodDTO;
  revision: number;
  /** Оновлення даних сесії; мутація лишається в очікуванні, доки дані не оновлено (наступний запит не зі старою ревізією). */
  onChanged: () => void | Promise<unknown>;
  /** Значення збережено: вікно, у якому показано форму (якщо воно є), закривається. */
  onDone?: () => void;
}

/**
 * Кількість навчальних тижнів сесії (2.5, `PATCH /session`). Семестр не змінюється. Межі 1–30 і наслідки
 * (`effectiveWeekCount` не нижче тижнів наявних занять) визначає backend; клієнт лише підказує.
 */
export default function SessionWeekCount({ period, revision, onChanged, onDone }: Props) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [text, setText] = useState(String(period.weekCount));
  // Знімок початкового значення; після власного збереження сторінка перемонтовує форму з новим значенням.
  const initialWeekCount = useRef(period.weekCount);
  useDirtyForm({ dirty: weekCountDirty(initialWeekCount.current, text), label: "Кількість тижнів" });
  const busy = useBusy();
  const mutation = useMutation({
    mutationFn: (weekCount: number) => api.patchSession(weekCount, revision),
    onSuccess: async () => {
      // Backend скинув результат аналізу: кеш не показує застарілих категорій.
      void queryClient.invalidateQueries({ queryKey: ["analysis"] });
      await onChanged();
      onDone?.();
    },
    onError: onChanged,
  });

  const parsed = parseWeekCount(text);
  const error = weekCountError(text);
  const hintId = `${uid}-hint`;
  const blocked = busy || mutation.isPending || parsed === null;

  function save() {
    if (blocked || parsed === null || parsed === period.weekCount) return;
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
            min={MIN_WEEK_COUNT}
            max={MAX_WEEK_COUNT}
            aria-describedby={hintId}
            aria-invalid={error !== null}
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
      {/* Повідомлення про розбіжність effectiveWeekCount і weekCount показує CheckPage (одне, за api.md §2). */}
      <p id={hintId} className={`text-small ${error ? "text-err-fg" : "text-muted"}`}>
        {error ?? `Допустимо від ${MIN_WEEK_COUNT} до ${MAX_WEEK_COUNT} тижнів.`}
      </p>
      <ErrorNote error={mutation.error} />
    </div>
  );
}
