import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "react-router-dom";
import ErrorNote from "../components/ErrorNote";
import ResultView from "../components/result/ResultView";
import AnalysisWaiting from "../components/result/AnalysisWaiting";
import { resultValidity } from "../lib/analysisView";
import { chooseScope } from "../lib/runAnalysis";
import { useAnalysis } from "../lib/useAnalysis";
import { useInput } from "../lib/useInput";
import { useRunAnalysis } from "../lib/useRunAnalysis";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/** Крок «Оцінка»: результат відновлюється через `GET /analysis` без нового запуску (§6.3). */
export default function ResultPage() {
  const { sessionId, input } = useInput();
  const { analysis } = useAnalysis();
  const queryClient = useQueryClient();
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

  const rerun = () => runner.run(chooseScope(input.data.data.readiness), revision);
  const checkState = () => void queryClient.invalidateQueries({ queryKey: ["analysis", sessionId] });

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
          {runner.error && <Alert tone="err">{runner.error.message}</Alert>}
          <ResultView analysis={current} busy={runner.busy} onRerun={rerun} onCheckState={checkState} />
        </>
      )}

      <Link to="/check" className={buttonClass({ variant: "secondary" })}>
        <Icon name="arrow-left" />
        Повернутися до перевірки даних
      </Link>
    </div>
  );
}
