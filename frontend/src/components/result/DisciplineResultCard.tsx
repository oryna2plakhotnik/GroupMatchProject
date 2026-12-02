import type { CalendarOverlapDTO, DisciplineAnalysis, GroupAnalysis } from "../../api";
import { disciplineName } from "../../lib/analysisView";
import { buildDisciplineCardView, type RowTone } from "../../lib/disciplineCardView";
import Card from "../../ui/Card";
import Chip from "../../ui/Chip";
import type { Catalog } from "./catalog";

interface Props {
  analysis: DisciplineAnalysis;
  groups: GroupAnalysis[];
  catalog: Catalog;
  /** Перетини з результату: з них кожне заняття отримує стан «вільно» або «перетин». */
  overlaps: CalendarOverlapDTO[];
  overviewComplete: boolean;
}

const STATUS_TEXT: Record<RowTone, string> = { ok: "text-ok-fg", err: "text-err-fg", muted: "text-muted", plain: "" };

/** Картка дисципліни (§6.5) у скороченому вигляді: назва й мітка категорії, «тип · кількість груп» і по рядку на кожне заняття («вільно» / «перетин»). */
export default function DisciplineResultCard({ analysis, groups, catalog, overlaps, overviewComplete }: Props) {
  const view = buildDisciplineCardView({ analysis, groups, catalog, overlaps, overviewComplete });
  return (
    <Card as="article" id={`discipline-${analysis.disciplineId}`} className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-h3">{disciplineName(catalog, analysis.disciplineId)}</h3>
          {view.subtitle && <p className="text-small text-muted">{view.subtitle}</p>}
        </div>
        {view.chip && (
          <div className="shrink-0">
            <Chip tone={view.chip.tone} icon={view.chip.icon}>
              {view.chip.label}
            </Chip>
          </div>
        )}
      </div>

      {view.rows.length > 0 && (
        <ul className="grid grid-cols-[auto_auto_auto_1fr_auto] items-baseline gap-x-2 gap-y-1.5 border-t border-line pt-3 text-small">
          {view.rows.map((r) => (
            <li key={r.key} className="col-span-full grid grid-cols-subgrid items-baseline">
              <span className="whitespace-nowrap text-center">{r.title}</span>
              <span aria-hidden="true">·</span>
              {r.day !== null && r.start !== null ? (
                <>
                  <span className="font-mono font-semibold">{r.day}</span>
                  <span className="font-mono font-semibold">{r.start}</span>
                </>
              ) : (
                <span className="col-span-2 font-mono font-semibold">{r.time}</span>
              )}
              <span className={`text-right ${STATUS_TEXT[r.tone]}`}>{r.status}</span>
              {r.conflictWith.length > 0 && (
                <ul className="col-span-full text-err-fg">
                  {r.conflictWith.map((name) => (
                    <li key={name} className="flex gap-2">
                      <span aria-hidden="true">·</span>
                      <span className="min-w-0">{name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
