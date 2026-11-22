import { useRef, useState } from "react";
import { comboboxKeyAction, initialActiveIndex } from "../lib/lessonTime";
import Icon from "./Icon";
import TimeInput from "./TimeInput";

interface Props {
  id: string;
  value: string;
  /** Типові значення для швидкого вибору (час «ГГ:ХХ»). */
  options: readonly string[];
  /** Час введено вручну в полі. */
  onType: (value: string) => void;
  /** Час вибрано зі списку. */
  onPick: (value: string) => void;
  listLabel: string;
  required?: boolean;
}

/**
 * Поле часу «ГГ:ХХ» зі списком типових значень (специфікація: docs/epics/08-data-corrections.md §6.7).
 * Час можна ввести вручну; стрілка вниз у полі або кнопка зі стрілкою відкривають список для швидкого вибору.
 * Фокус увесь час лишається в полі (ARIA-комбобокс з aria-activedescendant).
 */
export default function TimeCombobox({ id, value, options, onType, onPick, listLabel, required }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;

  function openList() {
    setActive(initialActiveIndex(value));
    setOpen(true);
  }

  function pick(time: string) {
    setOpen(false);
    onPick(time);
    input.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const action = comboboxKeyAction({ open, key: e.key, active, length: options.length });
    if (!action) return;
    e.preventDefault();
    if (action.type === "open") openList();
    else if (action.type === "close") {
      setOpen(false);
      input.current?.focus();
    } else if (action.type === "pick") pick(options[action.index]);
    else setActive(action.index);
  }

  // Список закривається, коли фокус залишає і поле, і список (Tab, клік поза компонентом).
  function onBlur(e: React.FocusEvent) {
    if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown} onBlur={onBlur}>
      <TimeInput
        ref={input}
        id={id}
        value={value}
        onValueChange={onType}
        required={required}
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-haspopup="listbox"
        aria-autocomplete="none"
        aria-activedescendant={open ? optionId(active) : undefined}
        className="pr-10"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={listLabel}
        // Не забирає фокус із поля в жодному браузері (Safari і Firefox на macOS не фокусують кнопку при кліку).
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) setOpen(false);
          else openList();
          input.current?.focus();
        }}
        // Розміри (h-[38px] = h-10 мінус межі, rounded-r-[7px]) прив'язані до CONTROL у ui/Field.tsx: змінюючи висоту поля, змініть і їх.
        className="absolute right-px top-px grid h-[38px] w-9 place-items-center rounded-r-[7px] text-muted hover:text-ink"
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
              id={optionId(i)}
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
