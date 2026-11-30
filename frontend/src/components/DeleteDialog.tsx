import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO, type LessonDTO } from "../api";
import { groupDeleteImpact } from "../lib/corrections";
import { useBusy } from "../lib/useBusy";
import { useInvalidateAnalysis } from "../lib/useInvalidateAnalysis";
import ConfirmDialog from "../ui/ConfirmDialog";
import ErrorNote from "./ErrorNote";

export type DeleteTarget =
  | { kind: "group"; group: GroupDTO; lessons: LessonDTO[] }
  | { kind: "lesson"; lesson: LessonDTO; label: string };

interface Props {
  target: DeleteTarget | null;
  revision: number;
  onChanged: () => void | Promise<unknown>;
  /** Діалог закрито (скасування або успішне видалення). */
  onClose: (deleted: boolean) => void;
}

/**
 * Підтвердження видалення помилково розпізнаної групи чи заняття (8.3, епік 8 §6.4). Видалення — лише для помилок
 * розпізнавання (`reason=PARSING_ERROR`), а не спосіб виключити небажану групу. Наслідки визначає backend.
 */
export default function DeleteDialog({ target, revision, onChanged, onClose }: Props) {
  const busy = useBusy();
  const invalidateAnalysis = useInvalidateAnalysis();
  const mutation = useMutation({
    mutationFn: (t: DeleteTarget) =>
      t.kind === "group" ? api.deleteGroup(t.group.id, revision) : api.deleteLesson(t.lesson.id, revision),
    onSuccess: async () => {
      invalidateAnalysis();
      await onChanged();
      onClose(true);
    },
    onError: onChanged,
  });

  const impact = target?.kind === "group" ? groupDeleteImpact(target.group.id, target.lessons) : null;
  const title = target?.kind === "group" ? `Видалити групу ${target.group.name}?` : "Видалити заняття?";

  function close() {
    mutation.reset();
    onClose(false);
  }

  return (
    <ConfirmDialog
      open={target !== null}
      title={title}
      confirmLabel="Видалити"
      confirmBusy={busy}
      onCancel={close}
      onConfirm={() => {
        if (!target || busy) return;
        mutation.mutate(target);
      }}
    >
      <p>
        Видаляйте лише помилково розпізнані записи. Щоб виключити небажану групу з вибору, видаляти її не потрібно:
        видалення не є способом підібрати розклад.
      </p>
      {target?.kind === "group" && impact && (
        <ul className="mt-2 list-disc pl-[18px]">
          <li>Буде видалено групу {target.group.name}.</li>
          {impact.removedLessons.length > 0 && (
            <li>Разом із нею буде видалено практичні заняття лише цієї групи: {impact.removedLessons.length}.</li>
          )}
          {impact.keptLessons.length > 0 && (
            <li>Практичні, спільні з іншими групами, залишаться: {impact.keptLessons.length}.</li>
          )}
          {impact.sharedLectures.length > 0 && <li>Спільні лекції залишаться.</li>}
          <li>Підтвердження змінених груп буде знято, а результат аналізу очищено.</li>
        </ul>
      )}
      {target?.kind === "lesson" && (
        <p className="mt-2">
          Буде видалено заняття: {target.label}. Підтвердження групи буде знято, а результат аналізу очищено.
        </p>
      )}
      <ErrorNote error={mutation.error} />
    </ConfirmDialog>
  );
}
