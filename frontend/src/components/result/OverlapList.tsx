import type { CalendarOverlapDTO } from "../../api";
import { inevitableLabel, OVERLAP_KIND_LABELS, PROOF_SCOPE_VIEWS, type Coverage } from "../../lib/analysisLabels";
import { DAY_LABELS } from "../../lib/labels";
import { formatWeeks } from "../../lib/weeks";
import Card from "../../ui/Card";
import type { Catalog } from "./catalog";

interface Props {
  overlaps: CalendarOverlapDTO[];
  catalog: Catalog;
  coverage: Coverage;
  overviewComplete: boolean;
}

/** Перелік перетинів (§6.7). Вид, неминучість і межі доведення — з DTO; геометрії тут ніхто не оцінює. */
export default function OverlapList({ overlaps, catalog, coverage, overviewComplete }: Props) {
  const label = (lessonId: string) => {
    const lesson = catalog.lessons.find((l) => l.id === lessonId);
    if (!lesson) return "невідоме заняття";
    const name = catalog.disciplines.find((d) => d.id === lesson.disciplineId)?.name ?? "невідома дисципліна";
    const groups = lesson.groupIds.map((id) => catalog.groups.find((g) => g.id === id)?.name ?? "?").join(", ");
    return `${name} (${groups})`;
  };
  return (
    <Card as="section" className="space-y-3">
      <h2 className="text-h3">Перетини занять</h2>
      <p className="text-small text-muted">
        Перетин показує, що два заняття збігаються в часі. Усі показані групи не потрібно відвідувати одночасно; чи можна уникнути
        перетину, вказано біля кожного.
      </p>
      {!overviewComplete && (
        <p className="text-small text-warn-fg">Огляд перетинів неповний: відсутність перетину тут не доведена.</p>
      )}
      {overlaps.length === 0 ? (
        <p className="text-small">Перетинів не знайдено.</p>
      ) : (
        <ul className="space-y-3">
          {overlaps.map((o) => (
            <li key={o.lessonIds.join("|")} className="space-y-0.5 text-small">
              <p className="font-semibold">
                {label(o.lessonIds[0])} ↔ {label(o.lessonIds[1])}
              </p>
              <p>
                {DAY_LABELS[o.day]}, {o.overlapStartTime}–{o.overlapEndTime}, спільні тижні: {formatWeeks(o.weeks)}
              </p>
              <p>{OVERLAP_KIND_LABELS[o.kind]}</p>
              <p>
                {inevitableLabel(o.isInevitable, coverage)}
                {o.proofScope && ` · ${PROOF_SCOPE_VIEWS[o.proofScope].label}`}
              </p>
              <p className="text-muted">{o.explanation}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
