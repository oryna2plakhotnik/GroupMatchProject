import { useState } from "react";
import { toneIcon, type EventTone } from "../../lib/calendarView";
import Icon from "../../ui/Icon";

const TONES: Record<EventTone, string> = {
  ok: "border-ok-bd border-l-[3px] border-l-ok-fg bg-soft",
  neu: "border-dashed border-line-strong bg-soft",
  warn: "border-warn-bd border-l-[3px] border-l-warn-fg bg-warn-bg",
  internal: "border-warn-bd border-l-[3px] border-l-warn-fg border-dashed bg-warn-bg",
  plain: "border-line bg-soft",
};

interface Props {
  title: string;
  subtitle: string;
  ariaLabel: string;
  tone: EventTone;
  focused: boolean;
  selected: boolean;
  onOpen: () => void;
}

/**
 * Одна подія календаря (фіксованої висоти: назва в два рядки, підпис — один; довша назва обрізається до «…», клік
 * розгортає її) — кнопка з повним `aria-label` (з часом). Час на картці не дублюється: він у лівій осі сітки.
 * Стан дублюється іконкою чи пунктиром, а для «без перетину» — лівою смугою й `aria-label`.
 */
export default function LessonEvent({ title, subtitle, ariaLabel, tone, focused, selected, onOpen }: Props) {
  const [expanded, setExpanded] = useState(false);
  const icon = toneIcon(tone);
  const ring = focused ? "outline outline-2 outline-offset-1 outline-accent" : "";
  const sel = selected ? "ring-2 ring-sel-hover" : "";
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-current={selected || undefined}
      data-focused={focused || undefined}
      aria-expanded={expanded}
      onClick={() => {
        setExpanded((v) => !v);
        onOpen();
      }}
      className={`relative flex min-w-0 flex-col overflow-hidden rounded-md border px-1.5 py-1 text-left ${expanded ? "min-h-[58px]" : "h-[58px]"} text-[12px] leading-4 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${TONES[tone]} ${ring} ${sel}`}
    >
      {icon && <Icon name={icon.name} size={13} className={`absolute right-1.5 top-1 ${icon.className}`} />}
      {/* Скорочується лише назва дисципліни; підпис групи («Гр. 1», «лекція») завжди видно під нею. */}
      <span className={`min-h-0 break-words font-semibold ${icon ? "pr-4" : ""} ${expanded ? "" : "line-clamp-2"}`}>{title}</span>
      <span className="shrink-0 text-[11px] text-muted">{subtitle}</span>
    </button>
  );
}
