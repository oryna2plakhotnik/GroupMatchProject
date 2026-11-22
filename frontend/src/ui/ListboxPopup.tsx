export interface ListboxOption {
  value: string;
  label: string;
}

interface Props {
  id: string;
  label: string;
  options: readonly ListboxOption[];
  /** Значення вибраного пункту. */
  selected: string;
  /** Індекс підсвіченого пункту (клавіатура, ARIA `aria-activedescendant`). */
  active: number;
  optionId: (index: number) => string;
  onPick: (value: string) => void;
  /** Цифри однакової ширини (для часу). */
  tabular?: boolean;
}

/**
 * Список пунктів для «Початок» (`TimeCombobox`) і «День» (`Dropdown`): вигляд задається в одному місці,
 * щоб ці поля не розходились. Керування відкриттям, клавіатурою й фокусом — у компоненті-власнику.
 */
export default function ListboxPopup({ id, label, options, selected, active, optionId, onPick, tabular }: Props) {
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={label}
      className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 flex min-w-[120px] flex-col gap-px rounded-ctl border border-line-strong bg-white p-1"
    >
      {options.map((o, i) => (
        <li
          key={o.value}
          id={optionId(i)}
          role="option"
          aria-selected={o.value === selected}
          // Не забирає фокус із поля чи кнопки.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(o.value)}
          className={`cursor-pointer rounded-md px-2.5 py-[7px] text-body hover:bg-info-bg ${tabular ? "tabular-nums" : ""} ${
            i === active ? "bg-info-bg" : ""
          } ${o.value === selected ? "font-semibold text-accent" : ""}`}
        >
          {o.label}
        </li>
      ))}
    </ul>
  );
}
