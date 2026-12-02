import type { AnalysisDTO, InputDTO } from "../../api";
import { toCalendarSource } from "../../lib/analysisView";
import { toggleFocus, type Focus } from "../../lib/calendarFocus";
import { buildCalendarContext } from "../../lib/calendarView";
import AllLessonsCalendar from "../calendar/AllLessonsCalendar";

interface Props {
  input: InputDTO;
  analysis: AnalysisDTO;
  /** `meta.inputRevision` з `GET /input`: за ним визначається, чи чинний каталог результату (overview.md §5.1). */
  revision: number;
  onWeekChange?: (week: number) => void;
  /** Тиждень ззовні: сторінка перекидає календар на перший тиждень вибраної дисципліни. */
  week?: number;
  /** Підсвічення групи за кліком: стан живе на сторінці, бо підсвічується й картка дисципліни справа. */
  focus?: Focus | null;
  onFocusChange?: (focus: Focus | null) => void;
}

/**
 * Календар занять на `/result` на реальних даних сервера. Джерело — `toCalendarSource`: каталог чинного COMPLETED
 * або `InputDTO` без позначок. Клік по занятті підсвічує його групу (повторний клік знімає) і з результатом прогортає до
 * картки дисципліни справа — локальні дії без запитів і мутацій (overview.md §5.3); окремої картки заняття й кнопок немає.
 */
export default function ResultCalendar({ input, analysis, revision, onWeekChange, week, focus = null, onFocusChange }: Props) {
  const source = toCalendarSource(input, analysis, revision);
  const context = buildCalendarContext(input, analysis, source);

  return (
    <AllLessonsCalendar
      source={source}
      context={context}
      focusedGroupIds={focus?.groupIds ?? []}
      onLessonClick={(lesson) => {
        const next = toggleFocus(focus, lesson);
        onFocusChange?.(next);
        // Картки дисциплін є лише у відображеному результаті (`details`); без нього прогортати нікуди.
        if (next && source.kind === "ANALYSIS") {
          const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          document.getElementById(`discipline-${next.disciplineId}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        }
      }}
      onWeekChange={onWeekChange}
      week={week}
      showUnplaced={false}
    />
  );
}
