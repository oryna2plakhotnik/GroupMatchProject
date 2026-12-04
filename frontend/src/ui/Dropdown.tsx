import { useRef, useState } from "react";
import { dropdownKeyAction } from "../lib/dropdownKeys";
import { controlClass } from "./Field";
import Icon from "./Icon";
import ListboxPopup from "./ListboxPopup";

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
  disabled?: boolean;
  /** Зміни тимчасово заблоковано (триває мутація), але фокус лишається: `aria-disabled` замість `disabled`. */
  busy?: boolean;
  /** Текст, коли значення не вибрано. */
  placeholder?: string;
}

/**
 * Випадаюче поле без введення тексту (наприклад, «День»). Вигляд і список такі самі, як у `TimeCombobox` («Початок»):
 * біле поле зі стрілкою праворуч. Замість нативного `<select>`, який на macOS має інший вигляд.
 * Клавіатура — логіка `TimeCombobox` плюс поведінка нативного select (`dropdownKeyAction`); фокус увесь час лишається на кнопці.
 */
export default function Dropdown({ id, value, options, onChange, listLabel, disabled, busy, placeholder }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const swallowSpaceClick = useRef(false);
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const current = options.find((o) => o.value === value);

  function openList() {
    if (busy) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }

  function pick(next: string) {
    setOpen(false);
    onChange(next);
    trigger.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (busy) return;
    const action = dropdownKeyAction({ open, key: e.key, active, length: options.length });
    if (!action) return;
    e.preventDefault();
    // Пробіл вибрав пункт на keydown; Firefox усе одно надсилає клік кнопки на keyup, тож його скасовує onKeyUp.
    if (e.key === " ") swallowSpaceClick.current = true;
    if (action.type === "open") openList();
    else if (action.type === "close") {
      setOpen(false);
      trigger.current?.focus();
    } else if (action.type === "pick") pick(options[action.index].value);
    else setActive(action.index);
  }

  function onKeyUp(e: React.KeyboardEvent) {
    if (e.key === " " && swallowSpaceClick.current) {
      swallowSpaceClick.current = false;
      e.preventDefault();
    }
  }

  // Список закривається, коли фокус залишає і кнопку, і список (Tab, клік поза компонентом).
  function onBlur(e: React.FocusEvent) {
    if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown} onKeyUp={onKeyUp} onBlur={onBlur}>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-disabled={busy || undefined}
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
        <span className={`truncate ${current ? "" : "text-muted"}`}>{current?.label ?? placeholder ?? ""}</span>
        {/* Розміри (h-[38px] = h-10 мінус межі) прив'язані до CONTROL у ui/Field.tsx: змінюючи висоту поля, змініть і їх. */}
        <span className="pointer-events-none absolute right-px top-px grid h-[38px] w-9 place-items-center text-muted">
          <Icon name={open ? "chevron-up" : "chevron-down"} />
        </span>
      </button>
      {open && (
        <ListboxPopup
          id={listId}
          label={listLabel}
          options={options}
          selected={value}
          active={active}
          optionId={optionId}
          onPick={pick}
          anchor={root}
        />
      )}
    </div>
  );
}
