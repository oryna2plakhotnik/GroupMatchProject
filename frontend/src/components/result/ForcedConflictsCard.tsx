import { FOCUS_TARGET_ATTR } from "../../lib/calendarFocus";
import type { AnalysisDetails } from "../../api";
import { forcedConflictViews } from "../../lib/forcedConflictsView";
import Card from "../../ui/Card";
import Chip from "../../ui/Chip";

interface Props {
  forcedConflicts: AnalysisDetails["forcedConflicts"];
  catalog: AnalysisDetails["catalog"];
  /** Підсвічена за кліком по занятті календаря або картці дисципліни. */
  highlightedDisciplineId?: string | null;
  /** Клік (Enter, пробіл) підсвічує групи дисципліни в календарі; повторний знімає. */
  onDisciplineClick?: (disciplineId: string) => void;
}

/**
 * «Неминучий за будь-якої групи» (`forcedConflicts`) у скороченому вигляді (ADR-0011 п. 3): дисципліна, мітка й
 * для кожної групи — з чим вона перетинається. Пояснення, межі доведення («лише для перевіреної частини»),
 * день, час і тижні — лише в HTML-звіті; пари мають «Не встановлено» у переліку перетинів вище. Лише подання DTO.
 */
export default function ForcedConflictsCard({ forcedConflicts, catalog, highlightedDisciplineId = null, onDisciplineClick }: Props) {
  if (forcedConflicts.length === 0) return null;
  const views = forcedConflictViews({ forcedConflicts, catalog });
  return (
    <Card as="section" className="space-y-3">
      <h2 className="text-h3">
        Неминучий за будь-якої групи
      </h2>
      {views.map((v) => {
        const highlighted = v.disciplineId === highlightedDisciplineId;
        return (
          // Клікабельна ціль підсвічення (role="button"), як картка дисципліни: Enter і пробіл з клавіатури.
          <article
            key={v.disciplineId}
            role="button"
            tabIndex={0}
            aria-pressed={highlighted}
            {...{ [FOCUS_TARGET_ATTR]: "" }}
            onClick={() => onDisciplineClick?.(v.disciplineId)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onDisciplineClick?.(v.disciplineId);
              }
            }}
            className={`cursor-pointer space-y-2 rounded-card border border-line p-3 ${highlighted ? "ring-2 ring-accent" : ""}`}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 text-small font-semibold">{v.disciplineName}</h3>
              <div className="shrink-0">
                <Chip tone="err" icon="alert">
                  Неминучий за будь-якої групи
                </Chip>
              </div>
            </div>
            <ul className="space-y-1.5 text-small">
              {v.groups.map((g) => (
                <li key={g.groupId}>
                  <span className="font-semibold">{g.groupName}</span>
                  {g.withLessons.map((w) => (
                    <p key={w} className="text-muted">
                      перетин із: {w}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </Card>
  );
}
