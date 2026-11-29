import type { LessonDTO } from "../../api";
import { lessonsOfGroup, type CalendarContext, groupName } from "../../lib/calendarView";
import { DAY_SHORT_LABELS, LESSON_TYPE_LABELS } from "../../lib/labels";
import { formatWeeks } from "../../lib/weeks";
import Chip from "../../ui/Chip";

interface Props {
  lessons: readonly LessonDTO[];
  groupId: string;
  ctx: CalendarContext;
}

/** Повний перелік занять групи з тижнями — незалежно від вибраного тижня (US-18). */
export default function GroupLessonsList({ lessons, groupId, ctx }: Props) {
  const own = lessonsOfGroup(lessons, groupId);
  return (
    <div className="rounded-ctl bg-soft px-4 py-3">
      <h4 className="text-[14px] font-semibold leading-5">Усі заняття групи {groupName(ctx, groupId)}</h4>
      {own.length === 0 ? (
        <p className="mt-1 text-small text-muted">Занять групи немає в даних.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {own.map((l) => (
            <li key={l.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-1.5 text-[14px] leading-5">
              <span className="font-semibold">{LESSON_TYPE_LABELS[l.type ?? ""] ?? "Тип не визначено"}</span>
              <span className="font-mono text-[13px]">
                {l.day ? DAY_SHORT_LABELS[l.day] : "день не вказано"} {l.startTime ?? "?"}–{l.endTime ?? "?"}
              </span>
              <span className="text-[13px] text-muted">{l.weeks && l.weeks.length > 0 ? `тижні ${formatWeeks(l.weeks)}` : formatWeeks(l.weeks)}</span>
              {l.room && <span className="text-[13px] text-muted">ауд. {l.room}</span>}
              {l.teacher && <span className="text-[13px] text-muted">{l.teacher}</span>}
              {l.calendarPlacement.status === "UNPLACED" && (
                <Chip tone="warn" icon="alert">
                  Не розміщено
                </Chip>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
