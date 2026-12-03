import { useMutation } from "@tanstack/react-query";
import { api, type DuplicateDecisionIn } from "../api";
import { duplicateDecisionRequest, type DuplicateCluster } from "../lib/duplicates";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import ErrorNote from "./ErrorNote";

type Decision = DuplicateDecisionIn["decision"];

interface Props {
  cluster: DuplicateCluster;
  disciplineName: string;
  revision: number;
  onChanged: () => void | Promise<unknown>;
}

interface ViewProps {
  cluster: DuplicateCluster;
  disciplineName: string;
  /** Рішення, запит на яке триває; `null`, якщо запиту немає. */
  pendingDecision: Decision | null;
  error: unknown;
  /** Застосунок зайнятий іншою дією. */
  disabled: boolean;
  onDecide: (decision: Decision) => void;
}

/**
 * Подання без запитів і стану: чиста функція від props, тож її перевіряють рендером у рядок без jsdom.
 * «Та сама група» обʼєднує записи в одну групу, «Різні групи» лишає їх окремими (епік 4 §14 п. 24).
 */
export function DuplicateResolutionView({
  cluster,
  disciplineName,
  pendingDecision,
  error,
  disabled,
  onDecide,
}: ViewProps) {
  const blocked = disabled || pendingDecision !== null;
  return (
    <div className="rounded-ctl bg-soft px-4 py-3">
      <p className="text-small">
        Група {cluster.name} зустрічається у кількох файлах розкладу. Це та сама група чи різні групи? Якщо та сама,
        записи обʼєднаються в одну групу, а однакові заняття буде показано один раз. Якщо різні, записи лишаться
        окремими. Нове рішення замінює попереднє для цих груп.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          loading={pendingDecision === "MERGE_SAME"}
          disabled={blocked}
          onClick={() => onDecide("MERGE_SAME")}
          aria-label={`Це та сама група ${cluster.name}, ${disciplineName}`}
        >
          Це та сама група
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={pendingDecision === "KEEP_DISTINCT"}
          disabled={blocked}
          onClick={() => onDecide("KEEP_DISTINCT")}
          aria-label={`Це різні групи ${cluster.name}, ${disciplineName}`}
        >
          Це різні групи
        </Button>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

/**
 * Можливий дубль групи з різних файлів (US-09.1): студент вирішує, чи це та сама група. Записи не зникають:
 * рішення лише знімає позначку дубля, а перевірку записів і помилки дає backend (`ErrorNote`).
 */
export default function DuplicateResolution({ cluster, disciplineName, revision, onChanged }: Props) {
  const busy = useBusy();
  const mutation = useMutation({
    mutationFn: (decision: Decision) => api.resolveDuplicate(duplicateDecisionRequest(cluster, decision), revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });

  return (
    <DuplicateResolutionView
      cluster={cluster}
      disciplineName={disciplineName}
      pendingDecision={mutation.isPending ? (mutation.variables ?? null) : null}
      error={mutation.error}
      disabled={busy}
      onDecide={(decision) => mutation.mutate(decision)}
    />
  );
}
