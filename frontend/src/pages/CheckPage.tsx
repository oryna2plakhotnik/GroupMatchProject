import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../api";
import AddDisciplineModal from "../components/AddDisciplineModal";
import { useRequestLeave } from "../components/DirtyFormsProvider";
import ErrorNote from "../components/ErrorNote";
import CheckBottomBar from "../components/check/CheckBottomBar";
import UnprocessedFilesDialog from "../components/check/UnprocessedFilesDialog";
import PlanListConfirm, { PlanListConfirmButton, usePlanListConfirm } from "../components/PlanListConfirm";
import AnalysisWaiting from "../components/result/AnalysisWaiting";
import RunAnalysisPanel from "../components/RunAnalysisPanel";
import { useHeaderSlot } from "../components/HeaderSlot";
import WeeksEditor from "../components/WeeksEditor";
import { needsAttention } from "../lib/attention";
import { bottomBarView } from "../lib/bottomBar";
import { checkView } from "../lib/checkView";
import { disciplineProgress } from "../lib/groupSummary";
import { shouldIntercept } from "../lib/guardedNavigation";
import { groupIssues } from "../lib/issues";
import { isInpReady, readinessView } from "../lib/status";
import { chooseScope } from "../lib/runAnalysis";
import { useInput } from "../lib/useInput";
import { useRunAnalysis } from "../lib/useRunAnalysis";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import StatusChip from "../ui/StatusChip";
import Stepper from "../ui/Stepper";
import CheckWorkspace from "./CheckWorkspace";

/** Крок 2: перевірка даних. Перелік дисциплін ІНП обраного семестру з групами й заняттями (US-06, US-09.2). */
export default function CheckPage() {
  const { sessionId, input, refresh } = useInput();
  const navigate = useNavigate();
  // Єдиний захист незбережених змін: вихід зі сторінки (запуск аналізу, «Додати дані») проходить через нього.
  const requestLeave = useRequestLeave();
  const runner = useRunAnalysis();
  const queryClient = useQueryClient();
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<unknown>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const headerSlot = useHeaderSlot();

  const data = input.data?.data;
  const revision = input.data?.meta.inputRevision ?? 0;
  // Одна мутація підтвердження для кнопки в нижній панелі й підсумку в картці.
  const confirmController = usePlanListConfirm(revision, refresh);
  const inpFile = data?.files.find((f) => f.sourceType === "INP");
  // Помилка фонового оновлення з наявними даними не підміняє сторінку (форми й чернетки не губляться).
  const view = checkView({
    pending: input.isPending,
    hasData: Boolean(data),
    hasError: Boolean(input.error),
    inpReady: Boolean(inpFile && isInpReady(inpFile.status)),
    runnerBusy: runner.busy,
  });

  if (!sessionId) return <Navigate to="/" replace />;
  if (view.kind === "loading") return <p className="text-muted">Завантажуємо дані…</p>;
  if (view.kind === "error") return <ErrorNote error={input.error} />;
  // Без опрацьованого ІНП перевіряти нічого: повертаємо на крок 1.
  if (view.kind === "redirect") return <Navigate to="/add" replace />;
  if (!data || !inpFile) return null;

  if (view.kind === "waiting") {
    return (
      <div className="mx-auto w-full max-w-[848px] space-y-6">
        <h1 className="sr-only">Виконуємо аналіз</h1>
        <Stepper current={3} />
        <div className="mx-auto w-full max-w-[576px]">
          <AnalysisWaiting phase={runner.phase} elapsedSeconds={runner.elapsedSeconds} />
        </div>
      </div>
    );
  }

  // Записи розкладу, які не вдалося віднести до жодної дисципліни, не належать жодній картці.
  const orphanRecords = data.unresolvedRecords.filter((r) => r.disciplineId === null);
  const attentionIds = new Set(
    data.disciplines.filter((d) => needsAttention(d, data.issues, data.unresolvedRecords)).map((d) => d.id),
  );
  const { complete: completeCount } = disciplineProgress(data.disciplines);
  // Неопрацьовані розклади: ІНП на цьому кроці вже опрацьовано. Заміна без повернення на крок 1.
  const failedSchedules = data.files.filter((f) => f.sourceType === "SCHEDULE" && f.status === "FAILED");
  const barView = bottomBarView({
    planListConfirmed: data.planListConfirmed,
    readiness: data.readiness,
    complete: completeCount,
    total: data.disciplines.length,
    failedFiles: failedSchedules.length,
  });

  const checkState = async () => {
    // Лише читання (`GET /analysis`); сторінка результату сама повертає сюди, якщо чинного запису немає.
    // Невдала перевірка лишає на `/check` із повідомленням, а не переносить помилку на `/result`.
    if (checking) return;
    setChecking(true);
    setCheckError(null);
    try {
      await queryClient.fetchQuery({ queryKey: ["analysis", sessionId], queryFn: api.getAnalysis, staleTime: 0 });
      navigate("/result");
    } catch (e) {
      setCheckError(e);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <Stepper current={2} />

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-h1">Перевірка дисциплін ІНП</h1>
          <p className="text-body text-muted">
            Перевірте розпізнані дисципліни. Якщо чогось бракує, додайте групи й заняття вручну.
          </p>
        </div>
        <AddDisciplineModal revision={revision} onChanged={refresh} />
      </div>

      {view.refreshError && (
        <Alert tone="warn" title="Не вдалося оновити дані">
          <p>
            Показано останній відомий стан. Введені вами незбережені зміни не втрачено: повторіть дію, коли з'єднання
            відновиться.
          </p>
          <ErrorNote error={input.error} />
          <Button className="mt-2" size="sm" variant="secondary" onClick={() => void refresh()}>
            Спробувати ще раз
          </Button>
        </Alert>
      )}

      {/* Блоків «Сесія» й «ІНП» у макеті немає: семестр і тижні — у шапці, статус файлу — на кроці 1.
          Лишаємо лише те, що застерігає: попередження опрацювання ІНП і заняття за межами навчальних тижнів. */}
      {inpFile.warnings.length > 0 && (
        <Alert tone="warn" title="Під час опрацювання ІНП є попередження">
          <ul className="mt-1 list-disc pl-[18px]">
            {inpFile.warnings.map((w, i) => (
              <li key={i}>
                {w.message}
                {w.location ? ` (${w.location})` : ""}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {/* Кількість тижнів змінюється олівцем у шапці (лише вона: семестр контракт не дозволяє). */}
      <WeeksEditor slot={headerSlot} period={data.period} revision={revision} onChanged={refresh} />
      {data.period.effectiveWeekCount > data.period.weekCount && (
        <Alert tone="warn">
          Заняття сягають {data.period.effectiveWeekCount}-го тижня, а навчальних тижнів у семестрі —{" "}
          {data.period.weekCount}.
        </Alert>
      )}
      {orphanRecords.length > 0 && (
        <Alert tone="warn" title="Ці записи розкладу не вдалося віднести до жодної дисципліни ІНП">
          <ul className="mt-1 list-disc pl-[18px]">
            {orphanRecords.map((record) => (
              <li key={record.id}>
                {record.message} ({record.location})
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <CheckWorkspace data={data} revision={revision} attentionIds={attentionIds} onChanged={refresh} />

      <Card className="space-y-4" as="section">
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-h3">Підсумок повноти</h2>
            {data.disciplines.length > 0 && (
              <span className="font-mono text-small text-muted">
                <span className="sr-only">Повні дані: </span>
                {completeCount} / {data.disciplines.length}
              </span>
            )}
          </div>
          <div aria-live="polite">
            <StatusChip view={readinessView(data.readiness)} />
          </div>
        </div>
        {/* Прогалини й підсумок підтвердження; сама дія підтвердження — у нижній панелі (спільний контролер). */}
        <PlanListConfirm data={data} revision={revision} onChanged={refresh} controller={confirmController} hideAction />
        <p className="text-small text-muted">
          Аналіз не змінює ваші дані й не використовує особистих побажань. Для дисциплін із неповними даними результат
          матиме часткове покриття: це буде позначено.
        </p>
        <ErrorNote error={checkError} />
      </Card>

      <CheckBottomBar
        view={barView}
        onOpenFiles={() => setFilesOpen(true)}
        leading={
          <Link
            to="/add"
            onClick={(event) => {
              // Звичайний клік іде через захист незбережених змін; клік зі службовою клавішею відкриває нову вкладку.
              if (!shouldIntercept(event)) return;
              event.preventDefault();
              requestLeave(() => navigate("/add"));
            }}
            className={buttonClass({ variant: "secondary" })}
          >
            <Icon name="arrow-left" />
            Додати дані
          </Link>
        }
        actions={
          <>
            <PlanListConfirmButton
              controller={confirmController}
              planListConfirmed={data.planListConfirmed}
              periodUnconfirmed={groupIssues(data.issues).periodUnconfirmed.length > 0}
            />
            <RunAnalysisPanel
              variant="bar"
              label={barView.runLabel}
              planListConfirmed={data.planListConfirmed}
              scope={chooseScope(data.readiness)}
              busy={runner.busy || checking}
              error={runner.error}
              onRun={(scope) => requestLeave(() => runner.run(scope ?? chooseScope(data.readiness), revision))}
              onCheckState={() => requestLeave(() => void checkState())}
            />
          </>
        }
      />
      <UnprocessedFilesDialog
        open={filesOpen && failedSchedules.length > 0}
        files={failedSchedules}
        revision={revision}
        onClose={() => setFilesOpen(false)}
        onChanged={refresh}
      />
    </div>
  );
}
