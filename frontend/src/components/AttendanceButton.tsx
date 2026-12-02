import { useMutation } from "@tanstack/react-query";
import { api, type DisciplineDTO } from "../api";
import { CONFIRM_LABELS } from "../lib/labels";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

interface Props {
  discipline: DisciplineDTO;
  revision: number;
  /** Оновлення даних сесії; якщо повертає проміс, кнопка чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Зміна режиму занять дисципліни: «Немає планових занять» чи повернення звичайного (`PUT …/attendance`).
 * Хук спільний для видимої кнопки й пункту меню дисципліни: мутація й повідомлення про помилку ті самі.
 */
export function useAttendanceToggle({ discipline, revision, onChanged }: Props) {
  const none = discipline.status === "NO_SCHEDULED_CLASSES";
  return useMutation({
    mutationFn: () => api.setAttendance(discipline.id, none ? "REGULAR" : "NO_SCHEDULED_CLASSES", revision),
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });
}

/**
 * «Немає планових занять» для дисципліни без регулярних занять і повернення звичайного режиму (US-06, НП-1).
 * Статус визначає backend: групи й заняття не видаляються. Коли кнопку показувати, вирішує `canDeclareNoClasses`.
 */
export default function AttendanceButton({ discipline, revision, onChanged }: Props) {
  const none = discipline.status === "NO_SCHEDULED_CLASSES";
  const busy = useBusy();
  const mutation = useAttendanceToggle({ discipline, revision, onChanged });
  const label = none ? CONFIRM_LABELS.regular : CONFIRM_LABELS.noClasses;

  return (
    <div className="space-y-1.5">
      <Button
        variant="secondary"
        size="sm"
        icon={none ? "plus" : "minus-circle"}
        loading={mutation.isPending}
        busy={busy}
        onClick={() => mutation.mutate()}
        aria-label={`${label}: ${discipline.name}`}
      >
        {label}
      </Button>
      <ErrorNote error={mutation.error} />
    </div>
  );
}
