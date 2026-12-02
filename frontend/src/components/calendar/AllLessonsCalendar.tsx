import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { CalendarSource } from "../../lib/analysisView";
import { clampWeek, emptySlots, layoutClusters, lessonsForWeek, timeAxis, toMinutes, visibleDays } from "../../lib/calendarLayout";
import type { PlacedEvent, PlacedLesson } from "../../lib/calendarLayout";
import {
  disciplineName,
  eventAriaLabel,
  eventSubtitle,
  lessonsCountLabel,
  groupName,
  LEGEND_LABELS,
  LEGEND_TONES,
  legendTones,
  lessonTone,
  type CalendarContext,
} from "../../lib/calendarView";
import { DAY_LABELS, DAY_SHORT_LABELS } from "../../lib/labels";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import GroupLessonsList from "./GroupLessonsList";
import LessonDetails from "./LessonDetails";
import LessonEvent from "./LessonEvent";
import UnplacedList from "./UnplacedList";
import WeekSwitcher from "./WeekSwitcher";

interface Props {
  source: CalendarSource;
  context: CalendarContext;
  focusedGroupId: string | null;
  onFocusGroup: (groupId: string | null) => void;
  onOpenAlternatives?: (disciplineId: string) => void;
  /** Повідомляє сторінку про показаний тиждень (з урахуванням стискання), щоб передати його у звіт. Лише подання. */
  onWeekChange?: (week: number) => void;
  /** За замовчуванням `true`. На `/result` секція «Не вдалося розмістити» стоїть у правій колонці (`ResultUnplaced`). */
  showUnplaced?: boolean;
}

/** Зразок кольору в легенді для кожного стану (збігається зі стилем картки в `LessonEvent`). */
const LEGEND_SWATCH: Record<(typeof LEGEND_TONES)[number], string> = {
  ok: "border border-ok-bd bg-ok-bg",
  neu: "border border-dashed border-line-strong",
  warn: "border border-warn-bd bg-warn-bg",
  internal: "border border-dashed border-warn-bd bg-warn-bg",
};

const minutesLabel = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Єдиний календар занять (ADR-0007; у UI підписаний «Календар занять»). Лише відображає `CalendarSource`; перемикання тижня, картка й фокус групи —
 * локальний стан без запитів і мутацій. Одночасні події однієї комірки йдуть рядками одна під одною (дизайн 5.0).
 */
export default function AllLessonsCalendar({ source, context, focusedGroupId, onFocusGroup, onOpenAlternatives, onWeekChange, showUnplaced = true }: Props) {
  const [week, setWeek] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const weekCount = Math.max(1, context.effectiveWeekCount);
  // Кількість тижнів може зменшитися зі зміною джерела: стан тижня теж стискається, а не лише вивід.
  const w = clampWeek(week, weekCount);
  if (w !== week) setWeek(w);
  useEffect(() => {
    onWeekChange?.(w);
  }, [w, onWeekChange]);

  const view = useMemo(() => {
    const days = visibleDays(source.lessons, weekCount);
    const inWeek = lessonsForWeek(source.lessons, w);
    const byDay = days.map((day) => ({ day, clusters: layoutClusters(inWeek.filter((l) => l.day === day)) }));
    const rows = [...new Set(byDay.flatMap((d) => d.clusters.map((c) => toMinutes(c[0].event.startTime))))].sort((a, b) => a - b);
    return { days, inWeek, byDay, rows, axis: timeAxis(inWeek) };
  }, [source.lessons, w, weekCount]);

  const legend = legendTones(source, context, view.inWeek, w);
  const selected = source.lessons.find((l) => l.id === selectedId) ?? null;
  const focusedHasLessons = focusedGroupId !== null && view.inWeek.some((l) => l.groupIds.includes(focusedGroupId));

  const renderEvent = (lesson: PlacedLesson) => (
    <LessonEvent
      key={lesson.id}
      title={disciplineName(context, lesson.disciplineId)}
      subtitle={eventSubtitle(context, lesson)}
      ariaLabel={eventAriaLabel(source, context, lesson, w)}
      tone={lessonTone(source, context, lesson, w)}
      focused={focusedGroupId !== null && lesson.groupIds.includes(focusedGroupId)}
      selected={selectedId === lesson.id}
      onOpen={() => setSelectedId(lesson.id)}
    />
  );

  return (
    <section aria-labelledby="calendar-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id="calendar-title" className="text-[20px] font-semibold leading-7">
            Календар занять
          </h2>
          <span className="text-small text-muted">
            {w} тиждень · {lessonsCountLabel(view.inWeek.length)}
          </span>
        </div>
        <WeekSwitcher
          week={w}
          weekCount={weekCount}
          onChange={(next) => setWeek(clampWeek(next, weekCount))}
        />
      </div>

      {legend.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          {legend.map((tone) => (
            <li key={tone} className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-3 w-3 rounded-[3px] ${LEGEND_SWATCH[tone]}`} /> {LEGEND_LABELS[tone]}
            </li>
          ))}
        </ul>
      )}

      {focusedGroupId !== null && (
        <div className="flex flex-wrap items-center gap-3 rounded-ctl bg-soft px-3 py-2 text-[13px]">
          <span>
            Підсвічено групу <b>{groupName(context, focusedGroupId)}</b>. Решта занять лишається видимою.
          </span>
          <Button variant="secondary" size="sm" onClick={() => onFocusGroup(null)}>
            Зняти підсвічування
          </Button>
        </div>
      )}

      {!view.axis && (
        <p className="text-small text-muted">У цьому тижні немає занять із підтвердженими днем, часом і тижнями.</p>
      )}

      {/* Широкі екрани: сітка днів × початків занять. Контейнер прокручується сам, сторінка — ні. */}
      <div className="hidden overflow-x-auto md:block">
        <div
          className="grid min-w-[600px] gap-1 text-[12px]"
          style={{ gridTemplateColumns: `40px repeat(${view.days.length}, minmax(96px, 1fr))` }}
        >
          <div />
          {view.days.map((d) => (
            <div key={d} className="py-1 text-center text-muted">
              {DAY_SHORT_LABELS[d]}
            </div>
          ))}
          {view.rows.map((start) => (
            <RowCells key={start} start={start} view={view} renderEvent={renderEvent} />
          ))}
        </div>
      </div>

      {/* Вузькі екрани: той самий вміст переліком за днями. */}
      <div className="space-y-3 md:hidden">
        {view.byDay
          .filter((d) => d.clusters.length > 0)
          .map(({ day, clusters }) => (
            <div key={day} className="flex flex-col gap-1.5">
              <h3 className="text-[13px] font-semibold text-muted">{DAY_LABELS[day]}</h3>
              {clusters.flat().map((p) => renderEvent(p.event))}
            </div>
          ))}
      </div>

      <p className="flex gap-2 text-[13px] leading-5 text-muted">
        <Icon name="info" size={15} className="mt-0.5 shrink-0" />
        Календар не є особистим планом. Усі показані групи не потрібно відвідувати одночасно.
      </p>

      {selected && (
        <LessonDetails
          lesson={selected}
          source={source}
          ctx={context}
          onFocusGroup={onFocusGroup}
          onOpenAlternatives={onOpenAlternatives}
          onClose={() => setSelectedId(null)}
        />
      )}

      {focusedGroupId !== null && (
        <>
          {!focusedHasLessons && (
            <p className="text-small text-muted">У групи {groupName(context, focusedGroupId)} немає занять у тижні {w}. Повний перелік — нижче.</p>
          )}
          <GroupLessonsList lessons={source.lessons} groupId={focusedGroupId} ctx={context} />
        </>
      )}

      {showUnplaced && (
        <UnplacedList lessons={source.lessons} records={context.unresolvedRecords} ctx={context} weekCount={weekCount} />
      )}
    </section>
  );
}

interface RowProps {
  start: number;
  view: { byDay: { day: number; clusters: PlacedEvent<PlacedLesson>[][] }[] };
  renderEvent: (lesson: PlacedLesson) => ReactNode;
}

function RowCells({ start, view, renderEvent }: RowProps) {
  const cells = view.byDay.map(({ day, clusters }) => ({
    day,
    here: clusters
      .filter((c) => toMinutes(c[0].event.startTime) === start)
      .flat()
      .sort((a, b) => a.lane - b.lane),
  }));
  // Рамка пунктиром — одна на всю клітинку; картки лягають поверх її верхньої частини (від'ємні відступи на 1 px рамки),
  // тож вона «ховається» за заняттями й видна лише навколо порожнього місця. Без порожнього місця рамка прозора.
  const empties = emptySlots(cells.map((c) => c.here.length));
  return (
    <>
      <div className="pt-2 font-mono text-[12px] leading-4 text-muted">{minutesLabel(start)}</div>
      {cells.map(({ day, here }, i) => (
        <div
          key={day}
          className={`flex min-h-[58px] flex-col gap-1 rounded-md border [&>button]:-mx-px [&>button:first-child]:-mt-px ${
            empties[i] > 0 ? "border-dashed border-line" : "border-transparent"
          }`}
        >
          {here.map((p) => renderEvent(p.event))}
        </div>
      ))}
    </>
  );
}
