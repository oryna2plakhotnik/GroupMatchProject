import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO } from "../api";
import { CONFIRM_LABELS } from "../lib/labels";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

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
export default function GroupConfirmButton({ group, disciplineName, revision, onChanged }: Props) {
  const confirmed = group.status === "COMPLETE";
  const mutation = useMutation({
    mutationFn: () => api.confirmGroup(group.id, !confirmed, revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });
  const label = confirmed ? CONFIRM_LABELS.groupCancel : CONFIRM_LABELS.groupConfirm;
  // Повторне підтвердження вже збереженого (`changed = false`), а група лишається неперевіреною (наприклад, є заняття,
  // яке не розміщено): це не помилка, але студент має зрозуміти, що кнопка нічого не змінила.
  const alreadySaved = !confirmed && mutation.data?.data.changed === false;

  return (
    <div className="mt-2 space-y-1.5">
      <Button
        variant="secondary"
        size="sm"
        icon={confirmed ? "x-circle" : "check-circle"}
        loading={mutation.isPending}
        onClick={() => mutation.mutate()}
        aria-label={`${label}: група ${group.name}, ${disciplineName}`}
      >
        {label}
      </Button>
      {alreadySaved && (
        <p className="text-small text-muted">
          Підтвердження вже збережено, але групу ще не можна вважати перевіреною: перегляньте зауваження в підсумку
          повноти.
        </p>
      )}
      <ErrorNote error={mutation.error} />
    </div>
  );
}
