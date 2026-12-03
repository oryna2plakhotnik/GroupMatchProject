import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO } from "../api";
import { bulkConfirm, isBulkResultCurrent } from "../lib/bulkConfirm";
import { CONFIRM_LABELS } from "../lib/labels";
import { useBusy } from "../lib/useBusy";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

interface Props {
  disciplineName: string;
  groups: GroupDTO[];
  revision: number;
  /** Оновлення даних сесії; кнопка чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Масове підтвердження складу занять усіх непідтверджених груп дисципліни. Кількість не виводиться на кнопці:
 * точний підсумок показано після виконання, бо які групи підтвердяться, вирішує сервер (409 GROUP_INCOMPLETE — пропуск).
 */
export default function BulkConfirmButton({ disciplineName, groups, revision, onChanged }: Props) {
  const busy = useBusy();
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
  if (!hasCandidates && !result) return null;
  const notConfirmed = result ? result.skipped.length + result.remaining.length : 0;

  return (
    <div className="space-y-2">
      {hasCandidates && (
        // Пояснення зліва, кнопка праворуч — як «Підтвердити відповідник» у блоці зіставлення.
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <p className="min-w-0 text-small text-muted">{CONFIRM_LABELS.bulkHint}</p>
          <Button
            variant="tonal"
            size="sm"
            icon="check-circle"
            loading={mutation.isPending}
            busy={busy}
            onClick={() => mutation.mutate()}
            aria-label={`${CONFIRM_LABELS.bulkConfirm}: ${disciplineName}`}
          >
            {CONFIRM_LABELS.bulkConfirm}
          </Button>
        </div>
      )}
      {result && !mutation.isPending && (
        <Alert tone={notConfirmed > 0 ? "warn" : "ok"}>
          {`Підтверджено груп: ${result.confirmed.length}.`}
          {notConfirmed > 0 && ` Не підтверджено: ${notConfirmed} (неповні дані або помилка).`}
        </Alert>
      )}
      {/* Помилку зупинки (напр. 412) лишаємо видимою й після оновлення ревізії: до наступного запуску. */}
      {mutation.data?.stoppedBy !== undefined && <ErrorNote error={mutation.data.stoppedBy} />}
    </div>
  );
}
