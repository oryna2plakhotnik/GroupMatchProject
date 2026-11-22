import { useRef, useState } from "react";
import { comboboxKeyAction } from "../lib/lessonTime";
import { controlClass } from "./Field";
import Icon from "./Icon";

export interface DropdownOption {
  value: string;
  label: string;
}

interface Props {
  id: string;
  value: string;
  options: readonly DropdownOption[];
  onChange: (value: string) => void;
  listLabel: string;
}

/**
 * Випадаюче поле без введення тексту (наприклад, «День»). Вигляд і список такі самі, як у `TimeCombobox` («Початок»):
 * біле поле зі стрілкою праворуч. Замість нативного `<select>`, який на macOS має інший вигляд.
 * Клавіатура — та сама логіка, що в `TimeCombobox` (`comboboxKeyAction`); фокус увесь час лишається на кнопці.
 */
export default function Dropdown({ id, value, options, onChange, listLabel }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const current = options.find((o) => o.value === value);

  function openList() {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }

  function pick(next: string) {
    setOpen(false);
    onChange(next);
    trigger.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const action = comboboxKeyAction({ open, key: e.key, active, length: options.length });
    if (!action) return;
    e.preventDefault();
    if (action.type === "open") openList();
    else if (action.type === "close") {
      setOpen(false);
      trigger.current?.focus();
    } else if (action.type === "pick") pick(options[action.index].value);
    else setActive(action.index);
  }

  // Список закривається, коли фокус залишає і кнопку, і список (Tab, клік поза компонентом).
  function onBlur(e: React.FocusEvent) {
    if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => {
          // Safari і Firefox на macOS не фокусують кнопку при кліку: без фокуса не працюють клавіатура й закриття по blur.
          trigger.current?.focus();
          if (open) setOpen(false);
          else openList();
        }}
        className={`${controlClass()} relative flex items-center pr-10 text-left`}
      >
        <span className="truncate">{current?.label ?? ""}</span>
        <span className="pointer-events-none absolute right-px top-px grid h-[38px] w-9 place-items-center text-muted">
          <Icon name={open ? "chevron-up" : "chevron-down"} />
        </span>
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={listLabel}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 flex min-w-[120px] flex-col gap-px rounded-ctl border border-line-strong bg-white p-1"
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={optionId(i)}
              role="option"
              aria-selected={o.value === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o.value)}
              className={`cursor-pointer rounded-md px-2.5 py-[7px] text-body hover:bg-info-bg ${
                i === active ? "bg-info-bg" : ""
              } ${o.value === value ? "font-semibold text-accent" : ""}`}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
