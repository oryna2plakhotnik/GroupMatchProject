import { useState } from "react";
import type { AnalysisDTO, InputDTO } from "../../api";
import { toCalendarSource } from "../../lib/analysisView";
import { buildCalendarContext } from "../../lib/calendarView";
import AllLessonsCalendar from "../calendar/AllLessonsCalendar";

interface Props {
  input: InputDTO;
  analysis: AnalysisDTO;
  /** `meta.inputRevision` з `GET /input`: за ним визначається, чи чинний каталог результату (overview.md §5.1). */
  revision: number;
  onWeekChange?: (week: number) => void;
}

/**
 * Календар «Усі заняття» на `/result` на реальних даних сервера. Джерело — `toCalendarSource`: каталог чинного COMPLETED
 * або `InputDTO` без позначок. Фокус групи й перехід до альтернатив — локальні дії без запитів і мутацій (overview.md §5.3).
 */
export default function ResultCalendar({ input, analysis, revision, onWeekChange }: Props) {
  const [focusedGroupId, setFocusedGroupId] = useState<string | null>(null);
  const source = toCalendarSource(input, analysis, revision);
  const context = buildCalendarContext(input, analysis, source);

  // Картки дисциплін із альтернативами є лише у відображеному результаті (`details`); без нього переходу немає.
  const openAlternatives = (disciplineId: string) => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(`discipline-${disciplineId}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <AllLessonsCalendar
      source={source}
      context={context}
      focusedGroupId={focusedGroupId}
      onFocusGroup={setFocusedGroupId}
      onOpenAlternatives={source.kind === "ANALYSIS" ? openAlternatives : undefined}
      onWeekChange={onWeekChange}
      showUnplaced={false}
    />
  );
}
