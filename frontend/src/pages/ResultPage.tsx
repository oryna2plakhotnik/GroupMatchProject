import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { BottomBarPortal } from "../components/BottomBarSlot";
import ErrorNote from "../components/ErrorNote";
import ReportAction from "../components/result/ReportAction";
import ReportNotice from "../components/result/ReportNotice";
import ResultCalendar from "../components/result/ResultCalendar";
import ResultUnplaced from "../components/result/ResultUnplaced";
import ResultView from "../components/result/ResultView";
import AnalysisWaiting from "../components/result/AnalysisWaiting";
import { exportAvailability, resultValidity } from "../lib/analysisView";
import { clearsFocus, toggleDisciplineFocus, type Focus } from "../lib/calendarFocus";
import { weekForDiscipline } from "../lib/calendarLayout";
import {
  downloadHtml,
  exportBlockedMessage,
  freshFromRefetch,
  noteForResult,
  revealScrollBehavior,
  saveReport,
  shouldRevealNote,
  type StoredNote,
} from "../report/reportFlow";
import { chooseScope } from "../lib/runAnalysis";
import { useAnalysis } from "../lib/useAnalysis";
import { useInput } from "../lib/useInput";
import { useRunAnalysis } from "../lib/useRunAnalysis";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import { CONTAINER } from "../ui/container";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/** Крок «Оцінка»: результат відновлюється через `GET /analysis` без нового запуску (§6.3). */
export default function ResultPage() {
  const { sessionId, input } = useInput();
  const { analysis } = useAnalysis();
  const runner = useRunAnalysis();
  // Тиждень, показаний у календарі: потрапляє в HTML-звіт, щоб знімок збігався з побаченим (epics/06 §6.6).
  const [week, setWeek] = useState(1);
  // Завантаження звіту: триває, і повідомлення про його результат.
  const [saving, setSaving] = useState(false);
  const [reportNote, setReportNote] = useState<StoredNote | null>(null);
  // Попередження й помилка (файлу немає) мають бути видимі: банер над кроками, а закріплена шапка результату лишається
  // на екрані під час прокрутки, тож прокручуємо вгору.
  useEffect(() => {
    if (!shouldRevealNote(reportNote?.note ?? null)) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    window.scrollTo({ top: 0, behavior: revealScrollBehavior(reduced) });
  }, [reportNote]);
  // Підсвічення за кліком по занятті календаря: підсвічує групу в календарі й картку дисципліни справа.
  const [focus, setFocus] = useState<Focus | null>(null);
  // Клік деінде (не по занятті календаря) скидає підсвічення; по занятті — його переносить чи знімає `toggleFocus`.
  useEffect(() => {
    if (!focus) return;
    const onClick = (event: MouseEvent) => {
      if (clearsFocus(event.target as Element | null)) setFocus(null);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [focus]);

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
  const rerun = () => {
    setReportNote(null);
    runner.run(chooseScope(input.data.data.readiness), revision);
  };
  // Один `GET /analysis` за раз: поки запит триває, кнопка неактивна (`busy`).
  const checkState = () => {
    setReportNote(null);
    if (!analysis.isFetching) void analysis.refetch();
  };

  // Звіт завантажується тут, окремого кроку немає. Лише для завершеного аналізу чинної редакції (api.md §14);
  // файл будується з одного свіжого `GET /analysis` (api.md §12), тиждень — із стану сторінки.
  const downloadReport = async () => {
    setSaving(true);
    setReportNote(null);
    try {
      const note = await saveReport({
        shown: current,
        revision,
        week,
        // `refetch()` не кидає помилку при збої: `freshFromRefetch` не дає взяти за свіжий результат кеш.
        refetch: async () => freshFromRefetch(await analysis.refetch()),
        buildHtml: async (fresh, options) => (await import("../report/buildReportHtml")).buildReportHtml(fresh, options),
        download: downloadHtml,
        now: () => new Date(),
      });
      // Успіх прив'язано до результату (після повторного запуску зникає); попередження й помилка до нього не прив'язані.
      setReportNote({ note, calculatedAt: current.calculatedAt });
    } finally {
      setSaving(false);
    }
  };

  const shownNote = noteForResult(reportNote, current.calculatedAt);

  // Кнопка звіту — у шапці «Оцінка сумісності груп».
  const reportAction = (
    <ReportAction
      disabled={!exportState.available}
      saving={saving}
      blockedMessage={exportState.available ? null : exportBlockedMessage(exportState.reason)}
      onDownload={() => void downloadReport()}
    />
  );

  return (
    <div className="mx-auto w-full space-y-6">
      {/* Stepper першим у контейнері: прихований заголовок перед ним додав би йому відступ space-y і зсунув би його вниз. */}
      <div className="relative">
        <Stepper current={4} />
        {shownNote && <ReportNotice note={shownNote} onDismiss={() => setReportNote(null)} />}
      </div>
      <h1 className="sr-only">Результат аналізу</h1>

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
          <ResultView
            analysis={current}
            busy={runner.busy || analysis.isFetching}
            onRerun={rerun}
            onCheckState={checkState}
            calendar={
              <ResultCalendar
                input={input.data.data}
                analysis={current}
                revision={revision}
                onWeekChange={setWeek}
                week={week}
                focus={focus}
                onFocusChange={setFocus}
              />
            }
            highlightedDisciplineId={focus?.disciplineId ?? null}
            onDisciplineClick={(disciplineId) => {
              const details = current.details;
              const groupIds = (details?.catalog.groups ?? []).filter((g) => g.disciplineId === disciplineId).map((g) => g.id);
              const next = toggleDisciplineFocus(focus, disciplineId, groupIds);
              setFocus(next);
              // Обрано дисципліну: календар перекидається на тиждень, де вона зустрічається (на поточному, якщо вона там є).
              if (next && details) {
                setWeek(weekForDiscipline(details.catalog.lessons, disciplineId, week, details.period.effectiveWeekCount));
              }
            }}
            actions={reportAction}
            unplaced={<ResultUnplaced input={input.data.data} analysis={current} revision={revision} />}
          />
        </>
      )}

      <BottomBarPortal>
        <section aria-label="Основні дії" className="border-t border-line bg-card py-3">
          <div className={`${CONTAINER} flex flex-wrap items-center gap-x-4 gap-y-2`}>
            <Link to="/check" className={buttonClass({ variant: "secondary" })}>
              <Icon name="arrow-left" />
              Повернутися до перевірки даних
            </Link>
          </div>
        </section>
      </BottomBarPortal>
    </div>
  );
}
