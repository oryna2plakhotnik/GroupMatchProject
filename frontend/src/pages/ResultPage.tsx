import { Link, Navigate } from "react-router-dom";
import ErrorNote from "../components/ErrorNote";
import ResultView from "../components/result/ResultView";
import AnalysisWaiting from "../components/result/AnalysisWaiting";
import { exportAvailability, resultValidity } from "../lib/analysisView";
import { exportBlockedMessage } from "../report/reportFlow";
import { chooseScope } from "../lib/runAnalysis";
import { useAnalysis } from "../lib/useAnalysis";
import { useInput } from "../lib/useInput";
import { useRunAnalysis } from "../lib/useRunAnalysis";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/** Крок «Оцінка»: результат відновлюється через `GET /analysis` без нового запуску (§6.3). */
export default function ResultPage() {
  const { sessionId, input } = useInput();
  const { analysis } = useAnalysis();
  const runner = useRunAnalysis();

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending || analysis.isPending) return <p className="text-muted">Завантажуємо результат…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;
  if (analysis.error) return <ErrorNote error={analysis.error} />;

  const revision = input.data.meta.inputRevision;
  const current = analysis.data?.data ?? null;
  const validity = resultValidity(current, revision);
  // Немає чинного результату для поточних даних: повертаємо на перевірку, де аналіз запускають явно.
  if (!current || validity === "NONE" || validity === "STALE" || validity === "NOT_CALCULATED") return <Navigate to="/check" replace />;

  const exportState = exportAvailability(current, revision);
  const rerun = () => runner.run(chooseScope(input.data.data.readiness), revision);
  // Один `GET /analysis` за раз: поки запит триває, кнопка неактивна (`busy`).
  const checkState = () => {
    if (!analysis.isFetching) void analysis.refetch();
  };

  return (
    <div className="mx-auto w-full max-w-[848px] space-y-6">
      <h1 className="sr-only">Результат аналізу</h1>
      <Stepper current={4} />

      {runner.busy ? (
        <div className="mx-auto w-full max-w-[576px]">
          <AnalysisWaiting phase={runner.phase} elapsedSeconds={runner.elapsedSeconds} />
        </div>
      ) : (
        <>
          {runner.error && (
            <Alert tone={runner.error.action === "OFFER_PARTIAL" || runner.error.action === "CHECK_STATE" ? "warn" : "err"}>
              <p>{runner.error.message}</p>
              {runner.error.action === "OFFER_PARTIAL" && (
                <Button className="mt-2" size="sm" variant="secondary" onClick={() => runner.run("VERIFIED_SUBSET", revision)}>
                  Запустити частковий аналіз
                </Button>
              )}
              {runner.error.action === "CHECK_STATE" && (
                <Button className="mt-2" size="sm" variant="secondary" disabled={analysis.isFetching} onClick={checkState}>
                  Перевірити стан
                </Button>
              )}
            </Alert>
          )}
          <ResultView analysis={current} busy={runner.busy || analysis.isFetching} onRerun={rerun} onCheckState={checkState} />
        </>
      )}

      <div className="flex flex-wrap gap-3">
        <Link to="/check" className={buttonClass({ variant: "secondary" })}>
          <Icon name="arrow-left" />
          Повернутися до перевірки даних
        </Link>
        {/* Звіт доступний лише для завершеного аналізу чинної редакції (api.md §14).
            TODO: коли AllLessonsCalendar підключать до /result, передати обраний тиждень: `state={{ week }}` (/report його читає; без стану — тиждень 1, epics/06 §6.6). */}
        {exportState.available ? (
          <Link to="/report" className={buttonClass({ variant: "primary" })}>
            Перейти до збереження звіту
            <Icon name="arrow-right" />
          </Link>
        ) : (
          <Button disabled>Перейти до збереження звіту</Button>
        )}
      </div>
      {!exportState.available && <p className="text-small text-muted">{exportBlockedMessage(exportState.reason)}</p>}
    </div>
  );
}
