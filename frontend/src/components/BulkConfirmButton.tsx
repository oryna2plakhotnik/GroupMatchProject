import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO } from "../api";
import { bulkConfirm, isBulkResultCurrent } from "../lib/bulkConfirm";
import { CONFIRM_LABELS } from "../lib/labels";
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
  if (!bulk.hasCandidates) return null;
  return (
    <Button
      variant="tonal"
      size="sm"
      icon="check-circle"
      loading={bulk.mutation.isPending}
      busy={busy}
      onClick={() => bulk.mutation.mutate()}
      aria-label={`${CONFIRM_LABELS.bulkConfirm}: ${disciplineName}`}
      title={CONFIRM_LABELS.bulkHint}
    >
      {CONFIRM_LABELS.bulkConfirm}
    </Button>
  );
}

/** Повідомлення про успіх не виводимо: стан груп видно за їхніми чипами. Показуємо лише те, що потребує уваги. */
export function BulkConfirmFeedback({ bulk }: { bulk: BulkConfirm }) {
  const { mutation, result, notConfirmed } = bulk;
  return (
    <>
      {result && !mutation.isPending && notConfirmed > 0 && (
        <Alert tone="warn">{`Не підтверджено: ${notConfirmed} (неповні дані або помилка).`}</Alert>
      )}
      {/* Помилку зупинки (напр. 412) лишаємо видимою й після оновлення ревізії: до наступного запуску. */}
      {mutation.data?.stoppedBy !== undefined && <ErrorNote error={mutation.data.stoppedBy} />}
    </>
  );
}
