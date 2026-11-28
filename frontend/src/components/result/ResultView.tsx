import type { AnalysisDTO } from "../../api";
import { overallStatus } from "../../lib/analysisView";
import Alert, { type AlertTone } from "../../ui/Alert";
import type { Tone } from "../../ui/Chip";
import Button from "../../ui/Button";
import Card from "../../ui/Card";
import DisciplineResultCard from "./DisciplineResultCard";
import OverlapList from "./OverlapList";

const alertTone = (tone: Tone): AlertTone => (tone === "neu" || tone === "man" ? "info" : tone);

interface Props {
  analysis: AnalysisDTO;
  busy: boolean;
  /** Повторний явний запуск (`POST`); сама сторінка його не викликає. */
  onRerun: () => void;
  /** `GET /analysis` для стану RUNNING; без автоопитування. */
  onCheckState: () => void;
}

/** Вміст сторінки результату для чинного запису аналізу (epics/05 §6.4–§6.5). Тексти пояснень — дослівно з DTO. */
export default function ResultView({ analysis, busy, onRerun, onCheckState }: Props) {
  const status = overallStatus(analysis);
  const details = analysis.details;
  const running = analysis.executionStatus === "RUNNING";
  const rerunnable = analysis.executionStatus !== "NOT_CALCULATED" && !running;

  return (
    <div className="space-y-6">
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

      {details && (
        <>
          {details.warnings.length > 0 && (
            <ul className="space-y-2">
              {details.warnings.map((w) => (
                <li key={`${w.code}-${w.message}`}>
                  <Alert tone="warn">{w.message}</Alert>
                </li>
              ))}
            </ul>
          )}

          <section className="space-y-3" aria-labelledby="disciplines-h">
            <h2 id="disciplines-h" className="text-h3">
              Категорії дисциплін
            </h2>
            {details.disciplineAnalysis.map((d) => (
              <DisciplineResultCard
                key={d.disciplineId}
                analysis={d}
                groups={details.groupCategories.filter((g) => g.disciplineId === d.disciplineId)}
                packages={details.linkedPackages}
                catalog={details.catalog}
                coverage={analysis.coverage}
              />
            ))}
          </section>

          <OverlapList
            overlaps={details.calendarOverlaps}
            catalog={details.catalog}
            coverage={analysis.coverage}
            overviewComplete={details.overlapOverviewComplete}
          />

          {/* Місце під календар «Усі заняття» (5.2, окрема задача): тут його ще немає. */}
          <Card dashed as="section" className="space-y-1.5">
            <h2 className="text-h3">Календар «Усі заняття»</h2>
            <p className="text-small text-muted">
              Календар не є особистим планом: усі показані групи не потрібно відвідувати одночасно. Сам календар додається окремою
              задачею (5.2) і ще не підключений.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
