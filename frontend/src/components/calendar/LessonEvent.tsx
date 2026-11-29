import type { PlacedLesson } from "../../lib/calendarLayout";
import type { EventTone } from "../../lib/calendarView";
import Icon from "../../ui/Icon";

const TONES: Record<EventTone, string> = {
  ok: "border-ok-bd border-l-[3px] border-l-ok-fg bg-soft",
  neu: "border-dashed border-line-strong bg-soft",
  warn: "border-warn-bd border-l-[3px] border-l-warn-fg bg-warn-bg",
  internal: "border-warn-bd border-l-[3px] border-l-warn-fg border-dashed bg-warn-bg",
  plain: "border-line bg-soft",
};

interface Props {
  lesson: PlacedLesson;
  title: string;
  subtitle: string;
  ariaLabel: string;
  tone: EventTone;
  focused: boolean;
  selected: boolean;
  onOpen: () => void;
}

/** Одна подія календаря — кнопка з повним `aria-label`. Колір завжди дублюється іконкою чи пунктиром. */
export default function LessonEvent({ lesson, title, subtitle, ariaLabel, tone, focused, selected, onOpen }: Props) {
  const ring = focused ? "outline outline-2 outline-offset-1 outline-accent" : "";
  const sel = selected ? "ring-2 ring-sel-hover" : "";
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-current={selected || undefined}
      data-focused={focused || undefined}
      onClick={onOpen}
      className={`min-w-0 rounded-md border px-1.5 py-1 text-left text-[12px] leading-4 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${TONES[tone]} ${ring} ${sel}`}
    >
      {tone !== "plain" && (
        <Icon
          name={tone === "warn" ? "alert" : tone === "ok" ? "check-circle" : "dashed"}
          size={13}
          className={`float-right ml-1 ${tone === "warn" ? "text-warn-fg" : tone === "ok" ? "text-ok-fg" : "text-muted"}`}
        />
      )}
      <span className="block break-words font-semibold">{title}</span>
      <span className="block text-[11px] text-muted">{subtitle}</span>
      <span className="block font-mono text-[11px]">
        {lesson.startTime}–{lesson.endTime}
      </span>
    </button>
  );
}
