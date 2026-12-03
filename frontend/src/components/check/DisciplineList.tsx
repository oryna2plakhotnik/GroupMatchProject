import type { ReactNode } from "react";
import type { DisciplineDTO } from "../../api";
import type { ListFilter } from "../../lib/disciplineList";
import { listBadge, type ListBadgeKind } from "../../lib/listBadge";
import { dataCompleteView, disciplineStatusView, type StatusView } from "../../lib/status";
import Button from "../../ui/Button";
import StatusChip from "../../ui/StatusChip";

interface Props {
  /** Дисципліни, видимі в поточному фільтрі, у порядку показу. */
  items: DisciplineDTO[];
  selectedId: string | null;
  filter: ListFilter;
  counts: { all: number; attention: number; complete: number };
  /** «N з M повні»: лише `DisciplineDTO.dataComplete`. Це не покриття аналізу. */
  progress: { complete: number; total: number };
  onSelect: (id: string) => void;
  onFilter: (filter: ListFilter) => void;
  /** Дія над усім переліком (підтвердження переліку): показується в картці прогресу під фільтрами. */
  listAction?: ReactNode;
}

const FILTERS: { value: ListFilter; label: string; key: keyof Props["counts"] }[] = [
  { value: "all", label: "Усі", key: "all" },
  { value: "attention", label: "Потребують дій", key: "attention" },
  { value: "complete", label: "Повні", key: "complete" },
];

function badgeView(discipline: DisciplineDTO, kind: ListBadgeKind): StatusView {
  if (kind === "no-classes") return { ...dataCompleteView(true), label: "Дані повні · без занять" };
  if (kind === "needs-matching" || kind === "not-found") return disciplineStatusView(discipline.status);
  return dataCompleteView(kind === "complete");
}

/** Список дисциплін ІНП із прогресом перевірки, фільтрами й вибором активної (ліва колонка Master-Detail). */
export default function DisciplineList({ items, selectedId, filter, counts, progress, onSelect, onFilter, listAction }: Props) {
  const percent = progress.total === 0 ? 0 : Math.round((progress.complete / progress.total) * 100);
  return (
    <div className="space-y-3">
      <div className="space-y-2.5 rounded-card border border-line bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-h3">Прогрес перевірки</h2>
          <span className="font-mono text-small text-muted">
            <span className="sr-only">Повні дані: </span>
            {`${progress.complete} з ${progress.total}`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Дисципліни з повними даними"
          aria-valuenow={progress.complete}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          className="h-1.5 overflow-hidden rounded-full bg-soft"
        >
          <div className="h-full rounded-full bg-ok-fg" style={{ width: `${percent}%` }} />
        </div>
        <div role="group" aria-label="Які дисципліни показувати" className="flex flex-wrap gap-2">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => onFilter(option.value)}
              className={`inline-flex h-8 items-center rounded-full border px-3 text-small font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                filter === option.value ? "border-transparent bg-primary text-on-primary" : "border-line-strong text-ink hover:bg-soft"
              }`}
            >
              {`${option.label} (${counts[option.key]})`}
            </button>
          ))}
        </div>
        {listAction && <div className="border-t border-line pt-3">{listAction}</div>}
      </div>

      {items.length === 0 ? (
        <div className="space-y-2 rounded-card border border-line bg-card p-4 text-small text-muted">
          <p>{counts.all === 0 ? "Дисциплін обраного семестру ще немає." : "За обраним фільтром дисциплін немає."}</p>
          {filter !== "all" && (
            <Button variant="secondary" size="sm" onClick={() => onFilter("all")}>
              Скинути фільтр
            </Button>
          )}
        </div>
      ) : (
        <nav aria-label="Дисципліни ІНП">
          <ul className="space-y-1.5">
            {items.map((discipline) => {
              const selected = discipline.id === selectedId;
              const view = badgeView(discipline, listBadge(discipline.status, discipline.dataComplete));
              return (
                <li key={discipline.id}>
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    onClick={() => onSelect(discipline.id)}
                    className={`flex w-full flex-col items-start gap-1.5 rounded-card border px-3.5 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected ? "border-accent bg-soft ring-1 ring-accent" : "border-line bg-card hover:bg-soft"
                    }`}
                  >
                    <span className="text-[14px] font-semibold leading-5">{discipline.name}</span>
                    <StatusChip view={view} />
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
