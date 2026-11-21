import { useEffect, useRef, useState } from "react";
import { initialActiveIndex, nextActiveIndex } from "../lib/lessonTime";
import { Input } from "./Field";
import Icon from "./Icon";

interface Props {
  id: string;
  value: string;
  /** Типові значення для швидкого вибору (час «HH:MM»). */
  options: readonly string[];
  /** Час введено вручну в полі. */
  onType: (value: string) => void;
  /** Час вибрано зі списку. */
  onPick: (value: string) => void;
  listLabel: string;
  required?: boolean;
}

/**
 * Поле часу зі списком типових значень (специфікація: docs/epics/08-data-corrections.md §6.7).
 * Час можна ввести вручну; стрілка в полі відкриває список для швидкого вибору.
 */
export default function TimeCombobox({ id, value, options, onType, onPick, listLabel, required }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const listId = `${id}-list`;

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(e: MouseEvent) {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [open]);

  function openList() {
    setActive(initialActiveIndex(value));
    setOpen(true);
  }

  // Після вибору й Esc фокус лишається на стрілці: у полі часу браузер підсвічує частину значення при фокусі.
  function pick(time: string) {
    setOpen(false);
    onPick(time);
    toggle.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (open) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        toggle.current?.focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        pick(options[active]);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActive(nextActiveIndex(active, e.key, options.length));
      }
      return;
    }
    // Поки список закритий, стрілки в самому полі змінюють час (стандартна поведінка поля часу).
    if (e.key === "ArrowDown" && (e.altKey || e.target !== input.current)) {
      e.preventDefault();
      openList();
    }
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <Input
        ref={input}
        id={id}
        type="time"
        value={value}
        onChange={(e) => onType(e.target.value)}
        required={required}
        className="pr-10 [&::-webkit-calendar-picker-indicator]:hidden"
      />
      <button
        ref={toggle}
        type="button"
        aria-label={listLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        // Розміри (h-[38px] = h-10 мінус межі, rounded-r-[7px]) прив'язані до CONTROL у ui/Field.tsx: змінюючи висоту поля, змініть і їх.
        className="absolute right-px top-px grid h-[38px] w-9 place-items-center rounded-r-[7px] text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <Icon name={open ? "chevron-up" : "chevron-down"} />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={listLabel}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 flex min-w-[120px] flex-col gap-px rounded-ctl border border-line-strong bg-white p-1"
        >
          {options.map((time, i) => (
            <li
              key={time}
              role="option"
              aria-selected={time === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(time)}
              className={`cursor-pointer rounded-md px-2.5 py-[7px] text-body tabular-nums hover:bg-info-bg ${
                i === active ? "bg-info-bg" : ""
              } ${time === value ? "font-semibold text-accent" : ""}`}
            >
              {time}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
