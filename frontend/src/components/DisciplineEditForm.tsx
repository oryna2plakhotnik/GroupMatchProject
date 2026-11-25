import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import {
  api,
  type DisciplineDTO,
  type DisciplinePatchIn,
  type Semester,
} from "../api";
import { isDisciplineType, isSemester, semesterChange } from "../lib/confirmUi";
import {
  DISCIPLINE_TYPE_LABELS,
  SEMESTER_NAMES,
  SEMESTER_QUALIFIERS,
} from "../lib/labels";
import { useBusy } from "../lib/useBusy";
import ConfirmDialog from "../ui/ConfirmDialog";
import Dropdown from "../ui/Dropdown";
import { Field } from "../ui/Field";
import ErrorNote from "./ErrorNote";

const TYPE_OPTIONS = Object.entries(DISCIPLINE_TYPE_LABELS).map(
  ([value, label]) => ({ value, label }),
);
const SEMESTER_OPTIONS = Object.entries(SEMESTER_NAMES).map(
  ([value, name]) => ({
    value,
    label: SEMESTER_QUALIFIERS[value]
      ? `${name} (${SEMESTER_QUALIFIERS[value]})`
      : name,
  }),
);

interface Props {
  discipline: DisciplineDTO;
  sessionSemester: Semester;
  revision: number;
  /** Оновлення даних сесії; якщо повертає проміс, форма чекає на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Виправлення типу й семестру дисципліни ІНП (US-06, US-08). Кожен вибір одразу зберігається окремим `PATCH`.
 * Семестр, відмінний від семестру сесії, спершу підтверджується в діалозі: дисципліна зникне з переліку цієї сесії,
 * а повернути її з інтерфейсу не можна (епік 2 §6.6). Скасування діалогу запиту не робить.
 */
export default function DisciplineEditForm({
  discipline,
  sessionSemester,
  revision,
  onChanged,
}: Props) {
  const uid = useId();
  const [pendingSemester, setPendingSemester] = useState<Semester | null>(null);

  const busy = useBusy();
  const mutation = useMutation({
    mutationFn: (patch: DisciplinePatchIn) =>
      api.patchDiscipline(discipline.id, patch, revision),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
  });

  function chooseType(value: string) {
    if (value === discipline.type || !isDisciplineType(value)) return;
    mutation.mutate({ type: value });
  }

  function chooseSemester(value: string) {
    if (!isSemester(value)) return;
    const change = semesterChange(value, discipline.semester, sessionSemester);
    if (change === "PATCH") mutation.mutate({ semester: value });
    else if (change === "CONFIRM") setPendingSemester(value);
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Тип дисципліни" htmlFor={`${uid}-type`}>
          <Dropdown
            id={`${uid}-type`}
            value={discipline.type ?? ""}
            options={TYPE_OPTIONS}
            listLabel="Тип дисципліни"
            placeholder="Не вказано"
            disabled={busy}
            onChange={chooseType}
          />
        </Field>
        <Field label="Семестр" htmlFor={`${uid}-semester`}>
          <Dropdown
            id={`${uid}-semester`}
            value={discipline.semester ?? ""}
            options={SEMESTER_OPTIONS}
            listLabel="Семестр"
            placeholder="Не вказано"
            disabled={busy}
            onChange={chooseSemester}
          />
        </Field>
      </div>
      <ErrorNote error={mutation.error} />
      <ConfirmDialog
        open={pendingSemester !== null}
        title="Змінити семестр дисципліни?"
        confirmLabel="Змінити семестр"
        onCancel={() => setPendingSemester(null)}
        onConfirm={() => {
          if (!pendingSemester || busy) return;
          const semester = pendingSemester;
          // Діалог закривається одразу: повторний клік «Змінити семестр» не надішле другий запит зі старою ревізією.
          setPendingSemester(null);
          mutation.mutate({ semester });
        }}
      >
        Дисципліна зникне з переліку цієї сесії. Повернути її з інтерфейсу не
        можна: для цього потрібна нова сесія.
      </ConfirmDialog>
    </div>
  );
}
