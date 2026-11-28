// МОК для розробки — не результат аналізу. Dev-маршрут `/dev/result-preview`: календар «Усі заняття» на фікстурах.
import { useState } from "react";
import type { AnalysisDTO, AnalysisDetails } from "../api";
import AllLessonsCalendar from "../components/calendar/AllLessonsCalendar";
import { toCalendarSource } from "../lib/analysisView";
import type { CalendarContext } from "../lib/calendarView";
import Alert from "../ui/Alert";
import {
  INPUT_REVISION,
  compatible,
  inputFor,
  nonOverlappingWeeks,
  noSolution,
  partial,
  partialNoSolution,
  timedOut,
} from "./fixtures/analysis";

const FIXTURES: Record<string, AnalysisDTO> = {
  "COMPLETED · сумісний вибір": compatible,
  "COMPLETED · немає рішення": noSolution,
  "COMPLETED · часткове покриття": partial,
  "COMPLETED · часткове покриття, немає рішення": partialNoSolution,
  "Непересічні тижні (D5)": nonOverlappingWeeks,
  "TIMED_OUT (джерело — InputDTO)": timedOut,
};

const catalogOf = (details: AnalysisDetails | null | undefined) => details?.catalog ?? null;

export default function ResultPreviewPage() {
  const [name, setName] = useState(Object.keys(FIXTURES)[0]);
  const [focused, setFocused] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const analysis = FIXTURES[name];
  // Для TIMED_OUT каталогу в результаті немає: календар показує вхід, тож беремо каталог сумісної фікстури.
  const catalog = catalogOf(analysis.details) ?? catalogOf(compatible.details);
  if (!catalog) return null;
  const input = inputFor(catalog);
  const source = toCalendarSource(input, analysis, INPUT_REVISION);
  const details = analysis.details;
  const context: CalendarContext = {
    disciplines: catalog.disciplines,
    groups: catalog.groups,
    unresolvedRecords: catalog.unresolvedRecords,
    effectiveWeekCount: details?.period.effectiveWeekCount ?? input.period.effectiveWeekCount,
    groupAnalysis: details?.groupCategories ?? null,
    labelCtx: details ? { mode: details.disciplineAnalysis[0]?.classificationMode ?? "GLOBAL", coverage: analysis.coverage } : null,
  };

  return (
    <div className="space-y-4 py-6">
      <Alert tone="warn" title="Демонстраційні дані">
        МОК для розробки — не результат аналізу. Сторінка існує лише в dev-збірці.
      </Alert>
      <label className="flex items-center gap-2 text-[14px]">
        Фікстура:
        <select
          className="rounded-ctl border border-line-strong bg-soft px-2 py-1"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setFocused(null);
            setNote(null);
          }}
        >
          {Object.keys(FIXTURES).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <div className="rounded-card border border-line bg-card p-5">
        <AllLessonsCalendar
          key={name}
          source={source}
          context={context}
          focusedGroupId={focused}
          onFocusGroup={setFocused}
          onOpenAlternatives={(id) => setNote(`Перехід до картки альтернатив дисципліни ${id} (на /result — прокручування).`)}
        />
        {note && <p className="mt-3 text-small text-muted">{note}</p>}
      </div>
    </div>
  );
}
