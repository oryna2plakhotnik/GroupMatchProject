import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { eventFromInside, placeListbox, type ListboxPlacement } from "../lib/listboxPlacement";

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
  /**
   * Поле, до якого прив'язано список. З ним список виводиться поверх сторінки чи модального вікна (портал +
   * position: fixed) і не обрізається прокруткою вікна; без нього лишається вбудованим (absolute) під власником.
   */
  anchor?: RefObject<HTMLElement>;
}

// На сервері (тести розмітки) useLayoutEffect не потрібен і викликає попередження.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const BASE =
  "z-20 flex min-w-[120px] flex-col gap-px rounded-ctl border border-line-strong bg-soft p-1";

/**
 * Список пунктів для «Початок» (`TimeCombobox`) і «День» (`Dropdown`): вигляд задається в одному місці,
 * щоб ці поля не розходились. Керування відкриттям, клавіатурою й фокусом — у компоненті-власнику.
 */
export default function ListboxPopup({ id, label, options, selected, active, optionId, onPick, tabular, anchor }: Props) {
  const list = useRef<HTMLUListElement>(null);
  const [placement, setPlacement] = useState<ListboxPlacement | null>(null);

  useBrowserLayoutEffect(() => {
    if (!anchor) return;
    const update = (e?: Event) => {
      // Прокрутка самого списку (у т. ч. scrollIntoView) не пересуває поле: перерахунок не потрібен.
      if (e && eventFromInside(list.current, e.target)) return;
      const field = anchor.current;
      const popup = list.current;
      if (!field || !popup) return;
      const next = placeListbox(field.getBoundingClientRect(), window.innerHeight, popup.scrollHeight);
      // Те саме місце — без нового стану, щоб прокрутка сторінки не викликала зайвих рендерів.
      setPlacement((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    update();
    // Прокрутка вмісту вікна чи сторінки й зміна розміру пересувають поле: список іде за ним.
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchor, options.length]);

  // Список з обмеженою висотою прокручується: підсвічений клавішами пункт лишається видимим.
  useEffect(() => {
    if (anchor) list.current?.querySelector(`[id="${optionId(active)}"]`)?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- реагуємо лише на зміну підсвіченого пункту
  }, [active]);

  const items = options.map((o, i) => (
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
  ));

  const field = anchor?.current;
  if (!anchor || !field || typeof document === "undefined") {
    return (
      <ul
        id={id}
        role="listbox"
        aria-label={label}
        className={`absolute left-0 right-0 top-[calc(100%+4px)] ${BASE}`}
      >
        {items}
      </ul>
    );
  }

  // Портал у найближчий <dialog>: модальне вікно в top layer, тож елемент поза ним опинився б під ним.
  const host = field.closest("dialog") ?? document.body;
  const style: React.CSSProperties = {
    position: "fixed",
    left: placement?.left,
    width: placement?.width,
    maxHeight: placement?.maxHeight,
    ...(placement?.side === "up" ? { bottom: placement.bottom } : { top: placement?.top }),
    // До першого вимірювання список невидимий, щоб не мигнув у хибному місці.
    visibility: placement ? "visible" : "hidden",
  };
  return createPortal(
    <ul
      id={id}
      ref={list}
      role="listbox"
      aria-label={label}
      style={style}
      // Перетягування смуги прокрутки не забирає фокус із поля (інакше список закрився б на blur).
      onMouseDown={(e) => e.preventDefault()}
      className={`${BASE} overflow-y-auto`}
    >
      {items}
    </ul>,
    host,
  );
}
