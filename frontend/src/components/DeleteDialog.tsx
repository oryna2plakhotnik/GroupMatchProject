import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO, type LessonDTO } from "../api";
import { groupDeleteImpact } from "../lib/corrections";
import { useBusy } from "../lib/useBusy";
import { useInvalidateAnalysis } from "../lib/useInvalidateAnalysis";
import ConfirmDialog from "../ui/ConfirmDialog";
import ErrorNote from "./ErrorNote";
import { groupLabel } from "../lib/groupLabel";

/** Ціль видалення — лише id: наслідки в тексті береться зі свіжих даних, а не зі знімка на мить кліку. */
export type DeleteTarget = { kind: "group"; groupId: string } | { kind: "lesson"; lessonId: string; label: string };

interface Props {
  target: DeleteTarget | null;
  groups: GroupDTO[];
  /** Усі заняття дисципліни. */
  lessons: LessonDTO[];
  revision: number;
  onChanged: () => void | Promise<unknown>;
  /** Діалог закрито (скасування або успішне видалення). */
  onClose: (deleted: boolean) => void;
}

/**
 * Підтвердження видалення помилково розпізнаної групи чи заняття (8.3, епік 8 §6.4). Видалення — лише для помилок
 * розпізнавання (`reason=PARSING_ERROR`), а не спосіб виключити небажану групу. Наслідки визначає backend.
 */
export default function DeleteDialog({ target, groups, lessons, revision, onChanged, onClose }: Props) {
  const busy = useBusy();
  const invalidateAnalysis = useInvalidateAnalysis();
  const mutation = useMutation({
    mutationFn: (t: DeleteTarget) =>
      t.kind === "group" ? api.deleteGroup(t.groupId, revision) : api.deleteLesson(t.lessonId, revision),
    onSuccess: async () => {
      invalidateAnalysis();
      await onChanged();
      onClose(true);
    },
    onError: onChanged,
  });

  const group = target?.kind === "group" ? groups.find((g) => g.id === target.groupId) : undefined;
  const lesson = target?.kind === "lesson" ? lessons.find((l) => l.id === target.lessonId) : undefined;
  const impact = target?.kind === "group" ? groupDeleteImpact(target.groupId, lessons) : null;
  const title = group ? `Видалити групу ${groupLabel(group)}?` : target?.kind === "group" ? "Видалити групу?" : "Видалити заняття?";

  function close() {
    // Запит, що вже виконується, скасувати не можна: поки він триває, діалог не закривається.
    if (mutation.isPending) return;
    mutation.reset();
    onClose(false);
  }

  return (
    <ConfirmDialog
      open={target !== null}
      title={title}
      confirmLabel="Видалити"
      alert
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
          <li>Буде видалено групу {group ? groupLabel(group) : ""}.</li>
          {impact.removedLessons.length > 0 && (
            <li>Разом із нею буде видалено практичні заняття лише цієї групи: {impact.removedLessons.length}.</li>
          )}
          {impact.keptLessons.length > 0 && (
            <li>Практичні, спільні з іншими групами, залишаться: {impact.keptLessons.length}.</li>
          )}
          {impact.sharedLectures.length > 0 && <li>Спільні лекції залишаться.</li>}
          <li>Підтвердження змінених груп буде знято, а результат аналізу очищено.</li>
          <li>Остаточні наслідки визначає сервер; наведене тут — за наявними даними.</li>
        </ul>
      )}
      {target?.kind === "lesson" && (
        <p className="mt-2">
          Буде видалено заняття: {target.label}. Підтвердження групи буде знято, а результат аналізу очищено.
        </p>
      )}
      {lesson && lesson.type === "PRACTICE" && lesson.groupIds.length > 1 && (
        <p className="mt-2">
          Це практичне заняття спільне для кількох груп: воно буде видалено для всіх цих груп, а не лише для тієї,
          під якою ви його відкрили.
        </p>
      )}
      <ErrorNote error={mutation.error} />
    </ConfirmDialog>
  );
}
