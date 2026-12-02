import { useEffect, useRef, useState } from "react";
import type { InputDTO } from "../api";
import { DirtyScopeContext, useRequestLeave } from "../components/DirtyFormsProvider";
import DisciplineList from "../components/check/DisciplineList";
import DisciplineDetail from "../components/DisciplineDetail";
import {
  filterCounts,
  initialFilter,
  initialSelection,
  neighbours,
  reconcileSelection,
  takeSnapshot,
  visibleDisciplines,
  type FilterSnapshot,
  type ListFilter,
} from "../lib/disciplineList";
import { disciplineProgress } from "../lib/groupSummary";
import { selectionSurvives } from "../lib/listBadge";
import Button from "../ui/Button";
import Card from "../ui/Card";

interface Props {
  data: InputDTO;
  revision: number;
  /** Ідентифікатори дисциплін, що потребують дій (`needsAttention`): обчислює сторінка. */
  attentionIds: ReadonlySet<string>;
  onChanged: () => void | Promise<unknown>;
}

interface ListState {
  filter: ListFilter;
  snapshot: FilterSnapshot;
}

/**
 * Master-Detail перевірки даних: ліворуч перелік дисциплін із прогресом і фільтрами, праворуч деталі вибраної.
 * Перемикання дисципліни, що знищує форму з незбереженими змінами, проходить через єдиний захист (область «detail»).
 * Деталі монтуються за `key` дисципліни: стан форм не просочується з однієї дисципліни в іншу, а оновлення даних
 * вибір і форми не скидає.
 */
export default function CheckWorkspace({ data, revision, attentionIds, onChanged }: Props) {
  const requestLeave = useRequestLeave();
  const disciplines = data.disciplines;
  const [list, setList] = useState<ListState>(() => {
    const filter = initialFilter(attentionIds.size);
    return { filter, snapshot: takeSnapshot(filter, disciplines, attentionIds) };
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const previousIds = useRef<string[]>([]);

  const visible = visibleDisciplines(disciplines, list.snapshot, attentionIds);
  const visibleIds = visible.map((d) => d.id);
  const effectiveId =
    selectedId === null
      ? initialSelection(visible, attentionIds)
      : reconcileSelection(selectedId, previousIds.current, visibleIds);

  // Попередній порядок потрібен, щоб після зникнення вибраної дисципліни перейти до сусідньої.
  useEffect(() => {
    previousIds.current = visibleIds;
  });
  useEffect(() => {
    if (effectiveId !== selectedId) setSelectedId(effectiveId);
  }, [effectiveId, selectedId]);

  const selected = disciplines.find((d) => d.id === effectiveId);
  const nav = neighbours(visibleIds, effectiveId);
  const counts = filterCounts(disciplines, attentionIds);
  const progress = disciplineProgress(disciplines);
  const disciplineNames = Object.fromEntries(disciplines.map((d) => [d.id, d.name]));
  const duplicateGroupIds = new Set(
    data.issues.filter((i) => i.code === "UNRESOLVED_DUPLICATE" && i.groupId).map((i) => i.groupId as string),
  );

  function select(id: string) {
    if (id === effectiveId) {
      setMobileOpen(false);
      return;
    }
    requestLeave(() => {
      setSelectedId(id);
      setMobileOpen(false);
    }, "detail");
  }

  function changeFilter(filter: ListFilter) {
    if (filter === list.filter) return;
    const snapshot = takeSnapshot(filter, disciplines, attentionIds);
    const nextIds = visibleDisciplines(disciplines, snapshot, attentionIds).map((d) => d.id);
    const apply = () => setList({ filter, snapshot });
    // Фільтр, що прибирає вибрану дисципліну, знищує її форми: тоді потрібен захист; інакше змінюємо одразу.
    if (selectionSurvives(effectiveId, nextIds)) apply();
    else requestLeave(apply, "detail");
  }

  const listView = (
    <DisciplineList
      items={visible}
      selectedId={effectiveId}
      filter={list.filter}
      counts={counts}
      progress={progress}
      onSelect={select}
      onFilter={changeFilter}
    />
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Вузький екран: перелік згортається в розкривний блок над деталями. */}
      <details
        open={mobileOpen}
        onToggle={(e) => setMobileOpen(e.currentTarget.open)}
        className="rounded-card border border-line bg-card lg:hidden"
      >
        <summary className="cursor-pointer px-4 py-3 text-[14px] font-semibold">
          {`Дисципліни (${counts.all})`}
          {nav ? ` · ${nav.position} з ${nav.total}` : ""}
        </summary>
        <div className="p-3">{mobileOpen ? listView : null}</div>
      </details>
      <div className="hidden lg:sticky lg:top-6 lg:block lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">{listView}</div>

      <div className="min-w-0 space-y-3">
        {selected ? (
          <>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon="arrow-left"
                aria-disabled={!nav?.previousId || undefined}
                onClick={() => nav?.previousId && select(nav.previousId)}
              >
                Попередня
              </Button>
              <Button
                variant="secondary"
                size="sm"
                iconRight="arrow-right"
                aria-disabled={!nav?.nextId || undefined}
                onClick={() => nav?.nextId && select(nav.nextId)}
              >
                Наступна
              </Button>
            </div>
            <DirtyScopeContext.Provider value="detail">
              <DisciplineDetail
                key={selected.id}
                discipline={selected}
                positionLabel={nav ? `${nav.position} з ${nav.total}` : undefined}
                groups={data.groups.filter((g) => g.disciplineId === selected.id)}
                lessons={data.lessons.filter((l) => l.disciplineId === selected.id)}
                candidates={data.mappingCandidates.filter((c) => c.disciplineId === selected.id)}
                courses={data.scheduleCourses}
                files={data.files}
                unresolved={data.unresolvedRecords.filter((r) => r.disciplineId === selected.id)}
                duplicateGroupIds={duplicateGroupIds}
                revision={revision}
                weekLimit={data.period.effectiveWeekCount}
                sessionSemester={data.period.semester}
                mappings={data.mappings}
                disciplineNames={disciplineNames}
                onChanged={onChanged}
              />
            </DirtyScopeContext.Provider>
          </>
        ) : (
          <Card className="text-small text-muted">
            {disciplines.length === 0
              ? "Дисциплін обраного семестру ще немає. Додайте пропущену дисципліну ІНП."
              : "Оберіть дисципліну зі списку або скиньте фільтр."}
          </Card>
        )}
      </div>
    </div>
  );
}
