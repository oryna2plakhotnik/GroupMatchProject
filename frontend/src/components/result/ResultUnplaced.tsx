import type { AnalysisDTO, InputDTO } from "../../api";
import { toCalendarSource } from "../../lib/analysisView";
import { unplacedCount } from "../../lib/calendarLayout";
import { buildCalendarContext } from "../../lib/calendarView";
import Card from "../../ui/Card";
import UnplacedList from "../calendar/UnplacedList";

interface Props {
  input: InputDTO;
  analysis: AnalysisDTO;
  /** `meta.inputRevision` з `GET /input`: за ним визначається джерело (як у `ResultCalendar`). */
  revision: number;
}

/**
 * «Не вдалося розмістити в календарі» для правої колонки `/result` — окремою карткою, лише коли є що показувати. Те саме джерело й контекст, що в календаря,
 * тож перелік не розходиться з сіткою; нової логіки немає.
 */
export default function ResultUnplaced({ input, analysis, revision }: Props) {
  const source = toCalendarSource(input, analysis, revision);
  const context = buildCalendarContext(input, analysis, source);
  const weekCount = Math.max(1, context.effectiveWeekCount);
  // Нерозміщених немає — блоку немає; коли є, він стоїть на своєму місці в правій колонці.
  if (unplacedCount(source.lessons, context.unresolvedRecords.length, weekCount) === 0) return null;
  return (
    <Card as="div">
      <UnplacedList
        lessons={source.lessons}
        records={context.unresolvedRecords}
        ctx={context}
        weekCount={weekCount}
      />
    </Card>
  );
}
