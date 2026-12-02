import { useMutation } from "@tanstack/react-query";
import { api, type DuplicateDecisionIn } from "../api";
import type { DuplicateCluster } from "../lib/duplicates";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

interface Props {
  cluster: DuplicateCluster;
  disciplineName: string;
  revision: number;
  onChanged: () => void | Promise<unknown>;
}

/**
 * Можливий дубль групи з різних файлів (US-09.1): студент вирішує, чи це та сама група. Записи не зникають:
 * рішення лише знімає позначку дубля, а перевірку записів і помилки дає backend (`ErrorNote`).
 */
export default function DuplicateResolution({ cluster, disciplineName, revision, onChanged }: Props) {
  const busy = useBusy();
  const mutation = useMutation({
    mutationFn: (decision: DuplicateDecisionIn["decision"]) =>
      api.resolveDuplicate({ recordType: "GROUP", recordIds: cluster.groupIds, decision }, revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });

  return (
    <div className="rounded-ctl bg-soft px-4 py-3">
      <p className="text-small">
        Група {cluster.name} зустрічається у кількох файлах розкладу. Це та сама група чи різні групи? Нове рішення
        замінює попереднє для цих груп.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          loading={mutation.isPending && mutation.variables === "MERGE_SAME"}
          disabled={busy || mutation.isPending}
          onClick={() => mutation.mutate("MERGE_SAME")}
          aria-label={`Це та сама група ${cluster.name}, ${disciplineName}`}
        >
          Це та сама група
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={mutation.isPending && mutation.variables === "KEEP_DISTINCT"}
          disabled={busy || mutation.isPending}
          onClick={() => mutation.mutate("KEEP_DISTINCT")}
          aria-label={`Це різні групи ${cluster.name}, ${disciplineName}`}
        >
          Це різні групи
        </Button>
      </div>
      <ErrorNote error={mutation.error} />
    </div>
  );
}
