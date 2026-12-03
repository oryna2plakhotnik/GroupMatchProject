import { useMutation } from "@tanstack/react-query";
import { api, type GroupDTO } from "../api";
import { duplicateDecisionRequest, mergedGroupCluster } from "../lib/duplicates";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

interface ViewProps {
  groupName: string;
  disciplineName: string;
  /** Кількість файлів, записи яких обʼєднано в групу. */
  sourceCount: number;
  pending: boolean;
  error: unknown;
  /** Застосунок зайнятий іншою дією. */
  disabled: boolean;
  onSplit: () => void;
}

/** Подання без запитів і стану (перевіряється рендером у рядок без jsdom). */
export function MergedGroupNoteView({
  groupName,
  disciplineName,
  sourceCount,
  pending,
  error,
  disabled,
  onSplit,
}: ViewProps) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-small text-muted">
      <span>Обʼєднано записи з {sourceCount} файлів.</span>
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        disabled={disabled || pending}
        onClick={onSplit}
        aria-label={`Це різні групи ${groupName}, ${disciplineName}`}
      >
        Це різні групи
      </Button>
      <ErrorNote error={error} />
    </div>
  );
}

interface Props {
  group: GroupDTO;
  disciplineName: string;
  revision: number;
  onChanged: () => void | Promise<unknown>;
}

/**
 * Група, обʼєднана за «Це та сама група» (кілька джерел). Дає змінити рішення: «Це різні групи» повертає записи
 * окремими групами (`KEEP_DISTINCT` для всіх записів). Для групи з одного джерела нічого не показує.
 */
export default function MergedGroupNote({ group, disciplineName, revision, onChanged }: Props) {
  const busy = useBusy();
  const cluster = mergedGroupCluster(group);
  const mutation = useMutation({
    mutationFn: () =>
      api.resolveDuplicate(
        duplicateDecisionRequest(cluster ?? { name: group.name, groupIds: [] }, "KEEP_DISTINCT"),
        revision,
      ),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });
  if (!cluster) return null;
  return (
    <MergedGroupNoteView
      groupName={group.name}
      disciplineName={disciplineName}
      sourceCount={cluster.groupIds.length}
      pending={mutation.isPending}
      error={mutation.error}
      disabled={busy}
      onSplit={() => mutation.mutate()}
    />
  );
}
