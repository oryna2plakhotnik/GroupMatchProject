import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type DisciplineDTO, type ScheduleCourseDTO } from "../api";
import { canConfirmSelection, courseOptions, manualMappingDirty, type MappingLike } from "../lib/manualMapping";
import { mappingErrorMessage } from "../lib/mapping";
import { useBusy } from "../lib/useBusy";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import { Option } from "../ui/Field";
import { useDirtyForm } from "./DirtyFormsProvider";
import ErrorNote from "./ErrorNote";

interface Props {
  discipline: DisciplineDTO;
  courses: ScheduleCourseDTO[];
  /** Підтверджені зіставлення сесії: за ними курси, зайняті іншими дисциплінами, недоступні. */
  mappings: MappingLike[];
  disciplineNames: Record<string, string>;
  revision: number;
  /** Оновлення даних сесії; якщо повертає проміс, кнопка чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
  /** Лише для тестів і сторінок, де список треба показати відкритим. */
  defaultOpen?: boolean;
}

/**
 * Ручний вибір відповідника серед курсів розкладів для дисциплін, яким його ще не підтверджено. Студент сам вказує
 * курс: сервіс нічого не підказує й не зіставляє автоматично. Чинний `PUT /disciplines/{id}/mapping` приймає будь-які
 * курси чинних розкладів, не зайняті іншою дисципліною; остаточно перевіряє сервер (409 `MAPPING_CONFLICT`).
 */
export default function ManualMappingPicker({
  discipline,
  courses,
  mappings,
  disciplineNames,
  revision,
  onChanged,
  defaultOpen = false,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [selected, setSelected] = useState<string[]>([]);
  const busy = useBusy();
  const options = courseOptions(courses, mappings, discipline.id, disciplineNames);
  useDirtyForm({ dirty: manualMappingDirty(open, selected), label: "Вибір відповідника" });

  const confirm = useMutation({
    mutationFn: () => api.confirmMapping(discipline.id, selected, revision),
    onSuccess: async () => {
      setSelected([]);
      setOpen(false);
      await onChanged();
    },
    onError: onChanged,
  });
  const blocked = busy || confirm.isPending || !canConfirmSelection(selected, options);
  const conflict = mappingErrorMessage(confirm.error);

  return (
    <div className="space-y-2.5">
      <Button
        variant="secondary"
        size="sm"
        icon={open ? "chevron-up" : "link"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Обрати відповідник вручну
      </Button>
      {open && (
        <div className="space-y-2.5 rounded-ctl border border-line bg-soft px-4 py-3">
          <p className="text-small text-muted">
            Перевірте, що вибраний курс — це та сама дисципліна: сервіс не звіряє назви за вас і нічого не підтверджує
            автоматично.
          </p>
          <fieldset>
            <legend className="mb-1.5 text-small font-medium">Курси розкладів</legend>
            <ul className="space-y-1.5">
              {options.map((option) => (
                <li key={option.id}>
                  <Option
                    type="checkbox"
                    checked={selected.includes(option.id)}
                    disabled={option.takenBy !== null}
                    onChange={(e) =>
                      setSelected(e.target.checked ? [...selected, option.id] : selected.filter((id) => id !== option.id))
                    }
                  >
                    <span>
                      <span className="font-semibold">{option.name}</span>{" "}
                      <span className="text-[13px] text-muted">({option.location})</span>
                      {option.takenBy !== null && (
                        <span className="block text-[13px] text-warn-fg">Уже зіставлено з «{option.takenBy}»</span>
                      )}
                    </span>
                  </Option>
                </li>
              ))}
            </ul>
          </fieldset>
          <Button
            variant="tonal"
            size="sm"
            icon="check-circle"
            loading={confirm.isPending}
            aria-disabled={blocked || undefined}
            onClick={() => !blocked && confirm.mutate()}
          >
            Підтвердити вибраний відповідник
          </Button>
          {conflict ? (
            <Alert tone="warn" title="Відповідник уже зайнято">
              {conflict}
            </Alert>
          ) : (
            <ErrorNote error={confirm.error} />
          )}
        </div>
      )}
    </div>
  );
}
