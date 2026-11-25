import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api, type DisciplineDTO, type MappingCandidateDTO, type ScheduleCourseDTO } from "../api";
import { candidateCourseNames, candidatesFor, mappingErrorMessage } from "../lib/mapping";
import { matchKindView } from "../lib/status";
import Alert from "../ui/Alert";
import Button from "../ui/Button";
import StatusChip from "../ui/StatusChip";
import ErrorNote from "./ErrorNote";

interface Props {
  discipline: DisciplineDTO;
  candidates: MappingCandidateDTO[];
  courses: ScheduleCourseDTO[];
  revision: number;
  /** Оновлення даних сесії; якщо повертає проміс, кнопки чекають на його завершення. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * Вибір відповідника дисципліни ІНП серед курсів розкладів (US-06, Епік 4 §6.5).
 * Кандидат лише пропонує відповідник: підтверджує студент, нічого автоматично. Правила перевіряє backend.
 */
export default function MappingBlock({ discipline, candidates, courses, revision, onChanged }: Props) {
  const shown = candidatesFor(discipline.id, candidates);
  // Кнопка, яку натиснуто: щоб підпис «Підтверджуємо…» стояв лише біля неї.
  const [pendingKind, setPendingKind] = useState<string | null>(null);

  const confirm = useMutation({
    mutationFn: (candidate: MappingCandidateDTO) =>
      api.confirmMapping(discipline.id, candidate.courseRecordIds, revision),
    onMutate: (candidate) => setPendingKind(candidate.matchKind),
    // Мутація лишається в очікуванні, доки дані не оновлено: наступний запит не піде зі старою ревізією.
    // Помилка перечитування (`invalidateQueries` без `throwOnError`) мутацію не скасовує: підтвердження вже збережене.
    onSuccess: async () => {
      await onChanged();
    },
    onError: onChanged,
    onSettled: () => setPendingKind(null),
  });

  // Статус NEEDS_MATCHING_CONFIRMATION за контрактом означає наявність кандидата (domain/effective.py), тож порожній
  // список можливий лише на мить між оновленнями даних; окремого тексту для нього немає (Епік 4 §14 п. 22–23).
  if (shown.length === 0) return null;

  const conflict = mappingErrorMessage(confirm.error);

  return (
    <div className="space-y-2.5">
      <p className="text-small text-muted">
        У розкладах знайдено можливі відповідники цієї дисципліни. Вони не підтверджуються автоматично: перевірте назву
        курсу й підтвердіть той, що відповідає вашому ІНП.
      </p>
      <ul className="space-y-2.5">
        {shown.map((candidate) => {
          // Кілька записів розкладу можуть мати однакову назву: показуємо кожну назву один раз.
          const names = [...new Set(candidateCourseNames(candidate, courses))];
          return (
            <li
              key={candidate.matchKind}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-ctl border border-line bg-soft px-4 py-3"
            >
              <div className="min-w-0 space-y-1">
                <StatusChip view={matchKindView(candidate.matchKind)} />
                <ul className="text-[14px] leading-5">
                  {names.map((name) => (
                    <li key={name} className="font-semibold">
                      {name}
                    </li>
                  ))}
                </ul>
              </div>
              <Button
                // Точний збіг назви — залита кнопка, часткового — контурна: так видно, який відповідник певніший.
                variant={candidate.matchKind === "EXACT" ? "tonal" : "secondary"}
                size="sm"
                icon="check-circle"
                loading={confirm.isPending && pendingKind === candidate.matchKind}
                disabled={confirm.isPending}
                onClick={() => confirm.mutate(candidate)}
                aria-label={`Підтвердити відповідник: ${[...new Set([discipline.name, ...names])].join(" — ")}`}
              >
                Підтвердити відповідник
              </Button>
            </li>
          );
        })}
      </ul>
      {conflict ? (
        <Alert tone="warn" title="Відповідник уже зайнято">
          {conflict}
        </Alert>
      ) : (
        <ErrorNote error={confirm.error} />
      )}
    </div>
  );
}
