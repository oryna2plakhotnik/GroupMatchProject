import { useEffect, useRef, useState } from "react";
import { FOCUS_TARGET_ATTR } from "../../lib/calendarFocus";
import { toneIcon, type EventTone } from "../../lib/calendarView";
import Icon from "../../ui/Icon";

const TONES: Record<EventTone, string> = {
  ok: "border-line bg-soft",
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
  onOpen: () => void;
}

/**
 * Одна подія календаря (фіксованої висоти: назва до двох рядків, підпис групи — один). Якщо назва не вміщується, сам
 * текст обрізається до «…» (підбирається виміром у прихованому дзеркалі, тож крапки не накладаються на літери й
 * не відриваються пробілом); підпис скорочується через `text-overflow`. Клік розгортає назву й підпис повністю і веде до картки дисципліни справа (`onOpen`) — кнопка з повним `aria-label` (з часом). Час на картці не дублюється: він у лівій осі сітки.
 * Стан дублюється іконкою чи пунктиром, а «без перетину» — нейтральний колір (як у «не встановлено»), стан читається з `aria-label` і легенди.
 */
export default function LessonEvent({ title, subtitle, ariaLabel, tone, focused, onOpen }: Props) {
  const [expanded, setExpanded] = useState(false);
  const icon = toneIcon(tone);
  const [shown, setShown] = useState(title);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const ghostRef = useRef<HTMLSpanElement>(null);
  // Підбираємо найдовший початок назви, що разом із «…» вміщується в два рядки. Міряємо в прихованому дзеркалі (того ж
  // шрифту й ширини), а не в самій назві, щоб не чіпати вузли, якими керує React. Лише в браузері.
  useEffect(() => {
    const wrap = wrapRef.current;
    const ghost = ghostRef.current;
    if (!wrap || !ghost) return;
    if (expanded) {
      setShown(title);
      return;
    }
    const fit = () => {
      const limit = (parseFloat(getComputedStyle(ghost).lineHeight) || 16) * 2 + 1;
      // Повна назва міряється по реальній ширині; обрізана — із запасом справа (0,5 rem), щоб «…» не впиралися в край.
      const fits = (text: string, slack: boolean) => {
        ghost.style.paddingRight = icon ? (slack ? "1.5rem" : "1rem") : slack ? "0.5rem" : "0";
        ghost.textContent = text;
        return ghost.offsetHeight <= limit;
      };
      if (fits(title, false)) {
        setShown(title);
        return;
      }
      let lo = 0;
      let hi = title.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (fits(`${title.slice(0, mid).trimEnd()}…`, true)) lo = mid;
        else hi = mid - 1;
      }
      setShown(`${title.slice(0, lo).trimEnd()}…`);
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [title, expanded, icon]);
  const ring = focused ? "outline outline-2 outline-offset-1 outline-accent" : "";
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      data-focused={focused || undefined}
      {...{ [FOCUS_TARGET_ATTR]: "" }}
      aria-expanded={expanded}
      onClick={() => {
        setExpanded((v) => !v);
        onOpen();
      }}
      className={`relative flex min-w-0 flex-col overflow-hidden rounded-md border px-1.5 py-1 text-left ${expanded ? "min-h-[58px]" : "h-[58px]"} text-[12px] leading-4 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${TONES[tone]} ${ring}`}
    >
      {icon && <Icon name={icon.name} size={13} className={`absolute right-1.5 top-1 ${icon.className}`} />}
      {/* Назва — до двох рядків, обрізана разом із «…»; підпис групи — один рядок (text-overflow). */}
      <span ref={wrapRef} className="relative min-h-0">
        <span className={`block break-words font-semibold ${icon ? "pr-4" : ""} ${expanded ? "" : "max-h-8 overflow-hidden"}`}>
          {expanded ? title : shown}
        </span>
        <span
          ref={ghostRef}
          aria-hidden="true"
          className="pointer-events-none invisible absolute left-0 top-0 block w-full break-words font-semibold"
        />
      </span>
      <span className={`shrink-0 text-[11px] text-muted ${expanded ? "break-words" : "truncate"}`}>{subtitle}</span>
    </button>
  );
}
