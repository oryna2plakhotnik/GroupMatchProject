import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import ErrorNote from "../components/ErrorNote";
import { exportAvailability, resultValidity } from "../lib/analysisView";
import { clampWeek } from "../lib/calendarLayout";
import { useAnalysis } from "../lib/useAnalysis";
import { useInput } from "../lib/useInput";
import { downloadHtml, exportBlockedMessage, isSameResult, REPORT_CHANGED_MESSAGE, reportFileName } from "../report/reportFlow";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/**
 * Крок «Збереження звіту»: клієнтський HTML-файл з одного свіжого `GET /analysis` (`api.md` §12, §14).
 * Тиждень календаря береться зі стану навігації (`/result`), інакше — 1.
 */
export default function ReportPage() {
  const { sessionId, input } = useInput();
  const { analysis } = useAnalysis();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "warn" | "err" | "ok"; text: string } | null>(null);

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending || analysis.isPending) return <p className="text-muted">Завантажуємо результат…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;
  if (analysis.error) return <ErrorNote error={analysis.error} />;

  const revision = input.data.meta.inputRevision;
  const current = analysis.data?.data ?? null;
  const validity = resultValidity(current, revision);
  if (!current || validity === "NONE" || validity === "NOT_CALCULATED") return <Navigate to="/check" replace />;

  const availability = exportAvailability(current, revision);
  const stateWeek = (location.state as { week?: number } | null)?.week;
  const weekCount = current.details?.period.effectiveWeekCount ?? 1;
  // Той самий тиждень, що потрапить у файл (звіт обмежує його теж).
  const week = clampWeek(typeof stateWeek === "number" ? stateWeek : 1, weekCount);

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      // Звіт — лише зі свіжого серверного результату, не з кешу (api.md §12).
      const fresh = (await analysis.refetch()).data?.data ?? null;
      const freshAvailability = exportAvailability(fresh, revision);
      if (!fresh || !isSameResult(current, fresh) || !freshAvailability.available) {
        setNote({ tone: "warn", text: freshAvailability.available ? REPORT_CHANGED_MESSAGE : exportBlockedMessage(freshAvailability.reason) });
        return;
      }
      const { buildReportHtml } = await import("../report/buildReportHtml");
      const now = new Date();
      downloadHtml(buildReportHtml(fresh, { week, generatedAt: now }), reportFileName(fresh.details?.period.semester ?? "semester", now));
      setNote({ tone: "ok", text: "Звіт збережено. Файл відкривається без інтернету й без входу в сервіс." });
    } catch {
      setNote({ tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[848px] space-y-6">
      <h1 className="sr-only">Збереження звіту</h1>
      <Stepper current={5} />

      <Card as="section" className="space-y-3">
        <h2 className="text-h3">Збереження звіту</h2>
        <p className="text-small">
          Звіт — окремий HTML-файл зі знімком результату: категорії груп, заміни, перетини, календар тижня {week}, повний перелік
          занять і межі висновків. Він не містить даних сесії й не потребує інтернету.
        </p>
        {!availability.available && <Alert tone="warn">{exportBlockedMessage(availability.reason)}</Alert>}
        {note && <Alert tone={note.tone}>{note.text}</Alert>}
        <Button disabled={!availability.available || busy} onClick={() => void save()}>
          {busy ? "Формуємо звіт…" : "Завантажити HTML-звіт"}
        </Button>
      </Card>

      <Link to="/result" className={buttonClass({ variant: "secondary" })}>
        <Icon name="arrow-left" />
        Повернутися до результату
      </Link>
    </div>
  );
}
