import { useRef, type ReactNode } from "react";
import type { AnalysisDTO } from "../../api";
import { overallStatus, resultClassificationMode } from "../../lib/analysisView";
import { useElementHeight } from "../../lib/useElementHeight";
import Alert, { type AlertTone } from "../../ui/Alert";
import type { Tone } from "../../ui/Chip";
import Button from "../../ui/Button";
import Card from "../../ui/Card";
import DisciplineResultCard from "./DisciplineResultCard";
import ForcedConflictsCard from "./ForcedConflictsCard";
import OverlapList from "./OverlapList";
import ResultSummaryBar from "./ResultSummaryBar";
import StickyTop from "./StickyTop";

const alertTone = (tone: Tone): AlertTone => (tone === "neu" || tone === "man" ? "info" : tone);

interface Props {
  analysis: AnalysisDTO;
  busy: boolean;
  /** Повторний явний запуск (`POST`); сама сторінка його не викликає. */
  onRerun: () => void;
  /** `GET /analysis` для стану RUNNING; без автоопитування. */
  onCheckState: () => void;
  /** Календар «Усі заняття» (`ResultCalendar`): його джерело — результат або `InputDTO`, тому слот не залежить від `details`. */
  calendar?: ReactNode;
  /** Дії над результатом (кнопка звіту): у шапці «Оцінка сумісності груп»; без результату — під календарем. */
  actions?: ReactNode;
  /** «Не вдалося розмістити в календарі»: у правій колонці після перетинів. */
  unplaced?: ReactNode;
  /** Дисципліна, підсвічена кліком по занятті календаря: її картка отримує рамку. */
  highlightedDisciplineId?: string | null;
  /** Клік по картці дисципліни: підсвічує її в календарі (повторний — знімає). */
  onDisciplineClick?: (disciplineId: string) => void;
}

/** Вміст сторінки результату для чинного запису аналізу (epics/05 §6.4–§6.5). Тексти пояснень — дослівно з DTO. */
export default function ResultView({ analysis, busy, onRerun, onCheckState, calendar, actions, unplaced, highlightedDisciplineId = null, onDisciplineClick }: Props) {
  const status = overallStatus(analysis);
  const details = analysis.details;
  const running = analysis.executionStatus === "RUNNING";
  const rerunnable = analysis.executionStatus !== "NOT_CALCULATED" && !running;
  // Для завершеного аналізу блок статусу («Сумісного рішення немає» тощо) не показується (рішення авторки): підсумок —
  // у шапці. Помилка, таймаут, «виконується» й «не виконано» без нього лишилися б без жодного пояснення, тож він там є.
  const showStatus = analysis.executionStatus !== "COMPLETED";
  // Шапка закріплена зверху; календар закріплюється під нею, тож його відступ дорівнює висоті шапки (разом із полями).
  const barRef = useRef<HTMLDivElement>(null);
  const barHeight = useElementHeight(barRef);
  const calendarCard = (
    <Card as="section" className="min-w-0 space-y-3">
      {/* Календар сам містить застереження НП-9; без нього (слот порожній) застереження лишається тут. */}
      {!calendar && (
        <p className="text-small text-muted">Календар не є особистим планом: усі показані групи не потрібно відвідувати одночасно.</p>
      )}
      {calendar}
    </Card>
  );

  return (
    <div className="space-y-6">
      {showStatus && (
        <Alert tone={alertTone(status.tone)} title={status.title}>
          <p>{status.description}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {running && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={onCheckState}>
                Перевірити стан
              </Button>
            )}
            {rerunnable && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={onRerun}>
                Запустити ще раз
              </Button>
            )}
          </div>
        </Alert>
      )}

      {/* Замість переліку попереджень: шапка з покриттям і перетинами за неминучістю (рішення авторки). */}
      {details && (
        <div ref={barRef} className="lg:sticky lg:top-0 lg:z-20 lg:-my-3 lg:bg-page lg:py-3">
          <ResultSummaryBar analysis={analysis} actions={actions} />
        </div>
      )}

      {/* Дизайн 5.0 (#87): календар зліва, праворуч колонка 340 px з перетинами й картками дисциплін; на вузькій ширині —
          в один стовпчик, календар першим. Без результату (`details = null`) лишається лише календар із `InputDTO`. */}
      <div className={`grid items-start gap-4 ${details ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
        {/* З результатом шапка й календар закріплені на широкому екрані: праворуч прокручуються дисципліни, а календар лишається
            видимим. Внутрішньої прокрутки немає, картка заняття з'являється під календарем (`StickyTop` підлаштовує
            закріплення під висоту). Без результату правої колонки немає, закріплювати нічого. */}
        {details ? <StickyTop topOffset={barHeight}>{calendarCard}</StickyTop> : calendarCard}

        {details && (
          <aside className="min-w-0 space-y-4" aria-label="Перетини та категорії дисциплін">
            <OverlapList
              overlaps={details.calendarOverlaps}
              catalog={details.catalog}
              groups={details.groupCategories}
              overviewComplete={details.overlapOverviewComplete}
              classificationMode={resultClassificationMode(details.disciplineAnalysis)}
            />

            {/* «Неминучий за будь-якої групи» (`forcedConflicts`): скорочено, повний виклад — у HTML-звіті (ADR-0011). */}
            <ForcedConflictsCard
              forcedConflicts={details.forcedConflicts}
              catalog={details.catalog}
              highlightedDisciplineId={highlightedDisciplineId}
              onDisciplineClick={onDisciplineClick}
            />

            {unplaced}

            <section className="space-y-3" aria-labelledby="disciplines-h">
              <h2 id="disciplines-h" className="text-h3">
                Категорії дисциплін
              </h2>
              {details.disciplineAnalysis.map((d) => (
                <DisciplineResultCard
                  key={d.disciplineId}
                  analysis={d}
                  groups={details.groupCategories.filter((g) => g.disciplineId === d.disciplineId)}
                  catalog={details.catalog}
                  overlaps={details.calendarOverlaps}
                  overviewComplete={details.overlapOverviewComplete}
                  highlighted={d.disciplineId === highlightedDisciplineId}
                  onToggleHighlight={() => onDisciplineClick?.(d.disciplineId)}
                />
              ))}
            </section>
          </aside>
        )}
      </div>

      {/* Без результату правої колонки немає: дії й нерозміщені лишаються під календарем, а не зникають. */}
      {!details && (actions || unplaced) && (
        <div className="space-y-4">
          {actions}
          {unplaced}
        </div>
      )}
    </div>
  );
}
