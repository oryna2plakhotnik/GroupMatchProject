import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, type GroupDTO } from "../api";
import { groupRenameDirty } from "../lib/draftDirty";
import { useBusy } from "../lib/useBusy";
import { useInvalidateAnalysis } from "../lib/useInvalidateAnalysis";
import Button from "../ui/Button";
import { Input } from "../ui/Field";
import { useDirtyForm } from "./DirtyFormsProvider";
import ErrorNote from "./ErrorNote";

interface Props {
  group: GroupDTO;
  revision: number;
  onChanged: () => void | Promise<unknown>;
  onDone: () => void;
}

/** Перейменування групи (8.3): `PATCH /groups/{id}` змінює лише назву. Правила (дубль назви, 409) перевіряє backend. */
export default function GroupRenameForm({ group, revision, onChanged, onDone }: Props) {
  const [name, setName] = useState(group.name);
  // Знімок початкової назви: після оновлення даних форма не стає «брудною» сама.
  const initialName = useRef(group.name);
  useDirtyForm({
    dirty: groupRenameDirty(initialName.current, name),
    label: `Нова назва групи ${initialName.current}`,
  });
  const input = useRef<HTMLInputElement>(null);
  const busy = useBusy();
  const invalidateAnalysis = useInvalidateAnalysis();
  const mutation = useMutation({
    mutationFn: (next: string) => api.patchGroup(group.id, next, revision),
    onSuccess: async () => {
      invalidateAnalysis();
      await onChanged();
      onDone();
    },
    onError: onChanged,
  });

  useEffect(() => input.current?.focus(), []);

  function save() {
    const next = name.trim();
    if (busy) return;
    if (next === group.name) onDone();
    else mutation.mutate(next);
  }

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <Input
          ref={input}
          aria-label={`Нова назва групи ${group.name}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            } else if (e.key === "Escape") {
              e.preventDefault();
              // Поки зберігається, форма не закривається: запит усе одно міг би перейменувати групу.
              if (!busy) onDone();
            }
          }}
          autoComplete="off"
          className="!h-8 !w-[160px] !px-2.5"
          invalid={Boolean(mutation.error)}
        />
        <Button size="sm" loading={mutation.isPending} busy={busy} onClick={save}>
          Зберегти назву
        </Button>
        <Button variant="link" busy={busy} onClick={onDone} className="!text-muted">
          Скасувати
        </Button>
      </div>
      <ErrorNote error={mutation.error} />
    </div>
  );
}
