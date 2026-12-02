import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { api, type DisciplineDTO } from "../api";
import { DISCIPLINE_TYPE_LABELS } from "../lib/labels";
import { addDisciplineDirty } from "../lib/draftDirty";
import { splitDisciplineFormError } from "../lib/disciplineFormErrors";
import { useBusy } from "../lib/useBusy";
import Button from "../ui/Button";
import Dropdown from "../ui/Dropdown";
import { Field, Input, Option } from "../ui/Field";
import { useDirtyForm } from "./DirtyFormsProvider";
import ErrorNote from "./ErrorNote";
import { useModalControl } from "./GuardedModal";

const TYPE_OPTIONS = Object.entries(DISCIPLINE_TYPE_LABELS).map(([value, label]) => ({ value, label }));

interface Props {
  revision: number;
  /** Оновлення даних сесії; мутація лишається в очікуванні, доки дані не оновлено (наступний запит не зі старою ревізією). */
  onChanged: () => void | Promise<unknown>;
  /** Лише для тестів і сторінок, де форму треба показати розгорнутою. */
  defaultOpen?: boolean;
  /** Форму показано в модальному вікні: без згортання й власного заголовка; закриття — через це. */
  onClose?: () => void;
}

/**
 * Ручне відновлення пропущеного пункту ІНП (2.5, `POST /disciplines`, US-09.2). Це не додавання довільної дисципліни:
 * студент підтверджує, що вона є в його ІНП. Семестр береться із сесії, правила назви перевіряє backend.
 */
export default function AddDisciplineForm({ revision, onChanged, defaultOpen = false, onClose }: Props) {
  const uid = useId();
  const queryClient = useQueryClient();
  // У модальному вікні (є `onClose`) форма завжди розгорнута, а закриття проходить через захист незбережених змін.
  const inModal = onClose !== undefined;
  const modal = useModalControl();
  const [open, setOpen] = useState(defaultOpen || inModal);
  const [name, setName] = useState("");
  const [type, setType] = useState<DisciplineDTO["type"]>(null);
  const [confirmed, setConfirmed] = useState(false);
  const busy = useBusy();
  useDirtyForm({ dirty: addDisciplineDirty({ name, type, confirmed }), label: "Нова дисципліна" });

  const mutation = useMutation({
    mutationFn: () => api.addDiscipline(name, type, revision),
    onSuccess: async () => {
      // Backend скинув підтвердження переліку й результат: кеш аналізу не показує застарілих категорій.
      void queryClient.invalidateQueries({ queryKey: ["analysis"] });
      setName("");
      setType(null);
      setConfirmed(false);
      await onChanged();
      onClose?.();
    },
    onError: onChanged,
  });

  const { nameMessages, general } = splitDisciplineFormError(mutation.error);
  const nameErrorId = `${uid}-name-error`;
  const blocked = busy || mutation.isPending || !confirmed || name.trim() === "";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!blocked) mutation.mutate();
  }

  if (!open) {
    return (
      <Button variant="link" icon="plus" onClick={() => setOpen(true)} aria-expanded={false}>
        Додати пропущену дисципліну ІНП
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-ctl border border-dashed border-line-strong bg-soft p-4 md:px-5">
      {!inModal && <p className="text-[14px] font-semibold leading-5">Додати пропущену дисципліну ІНП</p>}
      <p className="text-small text-muted">
        Лише для дисципліни, яка є у вашому ІНП, але не розпізнана. Це не змінює перелік вибіркових дисциплін і не
        дозволяє додати довільну дисципліну. Семестр — той самий, що й у сесії.
      </p>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Field
          label="Назва дисципліни"
          htmlFor={`${uid}-name`}
          error={nameMessages.length > 0 ? nameMessages.join(" ") : null}
          errorId={nameErrorId}
        >
          <Input
            id={`${uid}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            maxLength={200}
            aria-describedby={nameMessages.length > 0 ? nameErrorId : undefined}
            invalid={nameMessages.length > 0}
          />
        </Field>
        <Field label="Тип дисципліни" htmlFor={`${uid}-type`}>
          <Dropdown
            id={`${uid}-type`}
            value={type ?? ""}
            options={TYPE_OPTIONS}
            listLabel="Тип дисципліни"
            placeholder="Не вказано"
            onChange={(v) => setType(v as DisciplineDTO["type"])}
          />
        </Field>
      </div>
      <Option type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}>
        Ця дисципліна є в моєму ІНП
      </Option>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button type="submit" loading={mutation.isPending} aria-disabled={blocked || undefined}>
          Додати дисципліну
        </Button>
        {/* Поки зберігається, форма не закривається: запит усе одно додав би дисципліну. */}
        <Button
          variant="link"
          aria-disabled={busy || mutation.isPending || undefined}
          onClick={() => {
            if (busy || mutation.isPending) return;
            if (inModal) (modal ? modal.requestClose : onClose)?.();
            else setOpen(false);
          }}
          className="!text-muted"
        >
          Скасувати
        </Button>
      </div>
      <ErrorNote error={general} />
    </form>
  );
}
