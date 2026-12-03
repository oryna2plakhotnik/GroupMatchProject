// МОК для розробки — не результат аналізу. Dev-маршрут `/dev/report-preview`: згенерований HTML-звіт на фікстурах.
import { useMemo, useState } from "react";
import type { AnalysisDTO } from "../api";
import { buildReportHtml } from "../report/buildReportHtml";
import Alert from "../ui/Alert";
import { compatible, escaping, forcedConflicts, forcedConflictsPartial, nonOverlappingWeeks, noSolution, partial, partialNoSolution } from "./fixtures/analysis";

const FIXTURES: Record<string, AnalysisDTO> = {
  "COMPLETED · сумісний вибір": compatible,
  "COMPLETED · немає рішення": noSolution,
  "COMPLETED · часткове покриття": partial,
  "COMPLETED · часткове покриття, немає рішення": partialNoSolution,
  "COMPLETED · неминучий за будь-якої групи": forcedConflicts,
  "COMPLETED · неминучий за будь-якої групи, часткове покриття": forcedConflictsPartial,
  "Непересічні тижні (D5)": nonOverlappingWeeks,
  "Екранування": escaping,
};

export default function ReportPreviewPage() {
  const [name, setName] = useState(Object.keys(FIXTURES)[0]);
  const [week, setWeek] = useState(1);
  const html = useMemo(() => buildReportHtml(FIXTURES[name], { week, generatedAt: new Date() }), [name, week]);

  return (
    <div className="space-y-4 py-6">
      <Alert tone="warn" title="Демонстраційні дані">
        МОК для розробки — не результат аналізу. Сторінка існує лише в dev-збірці.
      </Alert>
      <div className="flex flex-wrap items-center gap-4 text-[14px]">
        <label className="flex items-center gap-2">
          Фікстура:
          <select className="rounded-ctl border border-line-strong bg-soft px-2 py-1" value={name} onChange={(e) => setName(e.target.value)}>
            {Object.keys(FIXTURES).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Тиждень:
          <input
            type="number"
            min={1}
            max={14}
            className="w-20 rounded-ctl border border-line-strong bg-soft px-2 py-1"
            value={week}
            onChange={(e) => setWeek(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
      </div>
      {/* sandbox без дозволів: навіть якби звіт містив скрипт, він не виконається. */}
      <iframe title="Попередній перегляд звіту" sandbox="" srcDoc={html} className="h-[80vh] w-full rounded-card border border-line bg-white" />
    </div>
  );
}
