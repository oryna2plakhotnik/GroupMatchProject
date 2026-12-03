import { useMutation } from "@tanstack/react-query";
import { useId } from "react";
import { api, type GroupDTO, type LessonDTO } from "../api";
import { bulkConfirm, isBulkResultCurrent } from "../lib/bulkConfirm";
import { CONFIRM_LABELS } from "../lib/labels";
import { notConfirmedMessage, notConfirmedReasons } from "../lib/notConfirmedReasons";
import { useBusy } from "../lib/useBusy";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

interface HookOptions {
  groups: GroupDTO[];
  revision: number;
  /** Оновлення даних сесії; кнопка чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Масове підтвердження складу занять усіх непідтверджених груп дисципліни. Кількість не виводиться: які групи
 * підтвердяться, вирішує сервер (409 GROUP_INCOMPLETE — пропуск). Кнопка стоїть у шапці дисципліни, а підсумок
 * про непідтверджені групи й помилку зупинки — окремо під нею (`BulkConfirmFeedback`), тож стан живе в хуку.
 */
export function useBulkConfirm({ groups, revision, onChanged }: HookOptions) {
  const mutation = useMutation({
    mutationFn: () =>
      bulkConfirm({
        groups,
        revision,
        confirm: async (id, rev) => ({ revision: (await api.confirmGroup(id, true, rev)).meta.inputRevision }),
      }),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSettled: async () => {
      await onChanged();
    },
  });
  const hasCandidates = groups.some((g) => g.status === "UNCHECKED_MISSING_DATA");
  const result = isBulkResultCurrent(mutation.data, revision) ? mutation.data : undefined;
  const notConfirmed = result ? result.skipped.length + result.remaining.length : 0;
  return { mutation, hasCandidates, result, notConfirmed };
}

export type BulkConfirm = ReturnType<typeof useBulkConfirm>;

export default function BulkConfirmButton({ bulk, disciplineName }: { bulk: BulkConfirm; disciplineName: string }) {
  const busy = useBusy();
  const hintId = useId();
  if (!bulk.hasCandidates) return null;
  return (
    <>
      {/* Пояснення: підказка для миші (title) і прихований підпис для зчитувачів та дотикових екранів (aria-describedby). */}
      <Button
        variant="tonal"
        size="sm"
        icon="check-circle"
        loading={bulk.mutation.isPending}
        busy={busy}
        onClick={() => bulk.mutation.mutate()}
        aria-label={`${CONFIRM_LABELS.bulkConfirm}: ${disciplineName}`}
        aria-describedby={hintId}
        title={CONFIRM_LABELS.bulkHint}
      >
        {CONFIRM_LABELS.bulkConfirm}
      </Button>
      <span id={hintId} className="sr-only">
        {CONFIRM_LABELS.bulkHint}
      </span>
    </>
  );
}

interface FeedbackProps {
  bulk: BulkConfirm;
  /** Групи й заняття дисципліни та групи з нерозвʼязаним дублем: з них складаються причини, чому групу не підтверджено. */
  groups: readonly GroupDTO[];
  lessons: readonly LessonDTO[];
  duplicateGroupIds: ReadonlySet<string>;
}

/**
 * Повідомлення про успіх не виводимо: стан груп видно за їхніми чипами. Показуємо лише те, що потребує уваги, і
 * називаємо причини (дубль групи, неповна лекція), а не загальне «неповні дані або помилка».
 */
export function BulkConfirmFeedback({ bulk, groups, lessons, duplicateGroupIds }: FeedbackProps) {
  const { mutation, result, notConfirmed } = bulk;
  const reasons = result
    ? notConfirmedReasons({
        groups,
        lessons,
        skippedGroupIds: [...result.skipped, ...result.remaining],
        duplicateGroupIds,
      })
    : [];
  return (
    <>
      {result && !mutation.isPending && notConfirmed > 0 && (
        <Alert tone="warn">{notConfirmedMessage(notConfirmed, reasons)}</Alert>
      )}
      {/* Помилку зупинки (напр. 412) лишаємо видимою й після оновлення ревізії: до наступного запуску. */}
      {mutation.data?.stoppedBy !== undefined && <ErrorNote error={mutation.data.stoppedBy} />}
    </>
  );
}
