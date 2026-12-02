import { useState } from "react";
import { FOCUS_TARGET_ATTR } from "../../lib/calendarFocus";
import type { CalendarOverlapDTO, DisciplineAnalysis, GroupAnalysis } from "../../api";
import { disciplineName } from "../../lib/analysisView";
import { buildDisciplineCardView, type RowTone } from "../../lib/disciplineCardView";
import Chip from "../../ui/Chip";
import type { Catalog } from "./catalog";

interface Props {
  analysis: DisciplineAnalysis;
  groups: GroupAnalysis[];
  catalog: Catalog;
  /** Перетини з результату: з них кожне заняття отримує стан «без перетину» або «перетин». */
  overlaps: CalendarOverlapDTO[];
  overviewComplete: boolean;
  /** Підсвічена за кліком по занятті календаря. */
  highlighted?: boolean;
  /** Клік (Enter, пробіл) по картці підсвічує її дисципліну в календарі. */
  onToggleHighlight?: () => void;
}

const STATUS_TEXT: Record<RowTone, string> = { ok: "text-ok-fg", err: "text-err-fg", muted: "text-muted", plain: "" };

/**
 * Назва рядка («Лекція», «Гр. 1»). Довга назва обрізається до «…» і не розсуває день та час; клік (або Enter) розгортає її
 * в межах тієї самої ширини колонки, переносячи по рядках, повторний клік згортає. Повна назва також у підказці.
 */
function RowTitle({ title }: { title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      title={title}
      aria-expanded={open}
      onClick={(event) => {
        // Розгортання назви не вмикає підсвічення картки.
        event.stopPropagation();
        setOpen((v) => !v);
      }}
      className={`max-w-[6rem] cursor-default text-center ${open ? "break-words" : "overflow-hidden text-ellipsis whitespace-nowrap"}`}
    >
      {title}
    </button>
  );
}

/** Картка дисципліни (§6.5) у скороченому вигляді: назва й мітка категорії, «тип · кількість груп» і по рядку на кожне заняття («без перетину» / «перетин»). */
export default function DisciplineResultCard({ analysis, groups, catalog, overlaps, overviewComplete, highlighted = false, onToggleHighlight }: Props) {
  const view = buildDisciplineCardView({ analysis, groups, catalog, overlaps, overviewComplete });
  return (
    // Не `Card`: уся картка — ціль підсвічення для миші, а з клавіатури підсвічення вмикає кнопка з назвою дисципліни
    // (її клік спливає до `onClick` картки). Сама картка не `role="button"`: вона містить інші кнопки (`RowTitle`).
    <article
      id={`discipline-${analysis.disciplineId}`}
      {...{ [FOCUS_TARGET_ATTR]: "" }}
      onClick={onToggleHighlight}
      className={`cursor-pointer space-y-3 rounded-card border border-line bg-card p-5 lg:scroll-mt-44 ${highlighted ? "ring-2 ring-accent" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-h3">
            <button
              type="button"
              aria-pressed={highlighted}
              className="cursor-pointer text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {disciplineName(catalog, analysis.disciplineId)}
            </button>
          </h3>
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
          {view.rows.map((r, i) => (
            <li
              key={r.key}
              className={`col-span-full grid grid-cols-subgrid items-baseline ${i > 0 && view.rows[i - 1].block !== r.block ? "mt-2" : ""}`}
            >
              <RowTitle title={r.title} />
              <span aria-hidden="true">·</span>
              {r.day !== null && r.start !== null ? (
                <>
                  <span className="font-mono font-semibold">{r.day}</span>
                  <span className="font-mono font-semibold">{r.start}</span>
                </>
              ) : (
                <span className="col-span-2 font-mono font-semibold">{r.time}</span>
              )}
              <span className={`whitespace-nowrap text-right ${STATUS_TEXT[r.tone]}`}>{r.status}</span>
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
    </article>
  );
}
