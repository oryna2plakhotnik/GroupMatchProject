import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO } from "../api";
import { CONFIRM_LABELS } from "../lib/labels";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";
import { groupLabel } from "../lib/groupLabel";

interface Props {
  group: GroupDTO;
  disciplineName: string;
  revision: number;
  /** Оновлення даних сесії; якщо повертає проміс, кнопка чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Підтвердження складу занять групи (US-06). Правила, зокрема 409 для групи без занять, перевіряє backend:
 * його повідомлення показує `ErrorNote`. Клієнт нічого не вирішує за сервер.
 */
export default function GroupConfirmButton({
  group,
  disciplineName,
  revision,
  onChanged,
}: Props) {
  const confirmed = group.status === "COMPLETE";
  const busy = useBusy();
  const mutation = useMutation({
    mutationFn: () => api.confirmGroup(group.id, !confirmed, revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });
  const label = confirmed
    ? CONFIRM_LABELS.groupCancel
    : CONFIRM_LABELS.groupConfirm;

  return (
    <div className="space-y-1.5">
      <Button
        variant="secondary"
        size="sm"
        icon={confirmed ? "x-circle" : "check-circle"}
        loading={mutation.isPending}
        busy={busy}
        onClick={() => mutation.mutate()}
        aria-label={`${label}: група ${groupLabel(group)}, ${disciplineName}`}
      >
        {label}
      </Button>
      <ErrorNote error={mutation.error} />
    </div>
  );
}
