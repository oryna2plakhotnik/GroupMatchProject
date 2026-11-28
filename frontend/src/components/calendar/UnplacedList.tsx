import type { LessonDTO, UnresolvedRecordDTO } from "../../api";
import { placementIssues } from "../../lib/calendarLayout";
import { disciplineName, groupsLabel, type CalendarContext } from "../../lib/calendarView";
import { PLACEMENT_REASON_LABELS } from "../../lib/analysisLabels";
import Chip from "../../ui/Chip";

interface Props {
  lessons: readonly LessonDTO[];
  records: readonly UnresolvedRecordDTO[];
  ctx: CalendarContext;
  /** `effectiveWeekCount` періоду: за ним визначається, чи придатні `weeks` `PLACEABLE`-заняття. */
  weekCount: number;
}

/** «Не вдалося розмістити в календарі»: `UNPLACED`-заняття й `unresolvedRecords` з причинами. Координат не вигадується. */
export default function UnplacedList({ lessons, records, ctx, weekCount }: Props) {
  const unplaced = lessons.filter((l) => l.calendarPlacement.status === "UNPLACED");
  const inconsistent = placementIssues(lessons, weekCount);
  const total = unplaced.length + inconsistent.length + records.length;
  return (
    <section aria-labelledby="unplaced-title" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id="unplaced-title" className="text-[16px] font-semibold leading-6">
          Не вдалося розмістити в календарі
        </h3>
        <Chip tone="neu" icon="info">
          {total}
        </Chip>
      </div>
      {total === 0 ? (
        <p className="text-small text-muted">Усі заняття мають підтверджені день, час і тижні.</p>
      ) : (
        <ul className="space-y-1.5 text-[13px] leading-5">
          {unplaced.map((l) => (
            <li key={l.id} className="rounded-ctl bg-soft px-3 py-2">
              <span className="font-semibold">{disciplineName(ctx, l.disciplineId)}</span> · {groupsLabel(ctx, l)}
              <span className="block text-muted">
                {l.calendarPlacement.reasons.map((r) => PLACEMENT_REASON_LABELS[r]).join("; ")}
              </span>
            </li>
          ))}
          {inconsistent.map((l) => (
            <li key={l.id} className="rounded-ctl bg-soft px-3 py-2">
              <span className="font-semibold">{disciplineName(ctx, l.disciplineId)}</span> · {groupsLabel(ctx, l)}
              <span className="block text-muted">
                Позначено як придатне до розміщення, але день, час або тижні відсутні чи поза межами семестру (1–{weekCount}):
                у календарі не показується. Перевірте дані заняття.
              </span>
            </li>
          ))}
          {records.map((r) => (
            <li key={r.id} className="rounded-ctl bg-soft px-3 py-2">
              <span className="font-semibold">{r.disciplineId ? disciplineName(ctx, r.disciplineId) : "Дисципліну не визначено"}</span>
              {r.groupIds.length > 0 && <> · групи {r.groupIds.map((id) => ctx.groups.find((g) => g.id === id)?.name ?? id).join(", ")}</>}
              <span className="block text-muted">{r.message}</span>
              <span className="block text-[12px] text-muted">{r.location}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-small text-muted">Невідомі тижні не означають, що заняття проходить щотижня.</p>
    </section>
  );
}
