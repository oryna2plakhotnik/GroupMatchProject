import { useEffect, useId, useRef, useState } from "react";
import type { MenuAction } from "../lib/menuActions";
import { menuKey, type MenuState } from "../lib/menuKeys";
import { menuPlacement, type MenuPlacement } from "../lib/menuPlacement";

export interface MenuItem extends MenuAction {
  onSelect: () => void;
}

interface Props {
  /** `id` тригера: на нього повертається фокус після закриття форми, яку відкрив пункт. */
  id: string;
  /** Доступна назва тригера: називає об'єкт, а не лише «Дії». */
  label: string;
  items: MenuItem[];
  /** Триває інша зміна даних: пункти недоступні (aria-disabled), але тригер працює. */
  busy?: boolean;
  /** Лише для тестів і сторінок, де меню треба показати відкритим. */
  defaultOpen?: boolean;
}

const CLOSED: MenuState = { open: false, active: -1 };

/**
 * Меню другорядних дій за шаблоном WAI-ARIA «Menu Button»: тригер із aria-haspopup, список role=menu з menuitem
 * (tabindex -1, фокус керується стрілками), Esc повертає фокус на тригер, клік поза меню закриває. Закрите меню не
 * рендерить пунктів. Недоступний пункт лишається з поясненням і не виконується.
 */
export default function Menu({ id, label, items, busy = false, defaultOpen = false }: Props) {
  const [state, setState] = useState<MenuState>(defaultOpen ? { open: true, active: 0 } : CLOSED);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [placement, setPlacement] = useState<MenuPlacement | null>(null);

  // Позиція меню рахується при відкритті. Прокрутка чи зміна розміру вікна закривають його: фіксоване меню
  // інакше відірвалося б від тригера.
  useEffect(() => {
    if (!state.open) {
      setPlacement(null);
      return;
    }
    const rect = trigger.current?.getBoundingClientRect();
    if (rect) {
      setPlacement(menuPlacement(rect, { width: window.innerWidth, height: window.innerHeight }, items.length));
    }
    const close = () => setState(CLOSED);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- позицію рахуємо лише при відкритті
  }, [state.open]);

  // Фокус іде на активний пункт: після розміщення меню й після кожного руху стрілок (без прокрутки сторінки).
  useEffect(() => {
    if (state.open && state.active >= 0 && placement) itemRefs.current[state.active]?.focus({ preventScroll: true });
  }, [state.open, state.active, placement]);

  // Клік поза меню закриває його, не забираючи фокус у того, по кому клікнули.
  useEffect(() => {
    if (!state.open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setState(CLOSED);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [state.open]);

  function onKeyDown(event: React.KeyboardEvent) {
    const outcome = menuKey(state, event.key, items.length);
    if (outcome.preventDefault) event.preventDefault();
    if (outcome.state !== state) setState(outcome.state);
    if (outcome.focusTrigger) trigger.current?.focus();
  }

  function select(item: MenuItem, disabled: boolean) {
    if (disabled) return;
    setState(CLOSED);
    // Фокус повертається на тригер до дії: форма чи діалог, які відкриває пункт, забирають його вже після цього.
    trigger.current?.focus();
    item.onSelect();
  }

  return (
    <div ref={root} className="relative inline-block" onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={state.open}
        aria-controls={state.open ? menuId : undefined}
        onClick={() => setState(state.open ? CLOSED : { open: true, active: 0 })}
        className="inline-grid h-8 w-8 place-items-center rounded-ctl border border-line-strong text-muted hover:bg-soft hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span aria-hidden="true" className="text-[18px] leading-none">
          ⋯
        </span>
      </button>
      {state.open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={label}
          // Фіксована позиція: меню не обрізає overflow таблиці. До розрахунку позиції воно приховане.
          style={{ position: "fixed", visibility: placement ? "visible" : "hidden", ...placement }}
          className="z-20 min-w-[220px] rounded-ctl border border-line-strong bg-card p-1"
        >
          {items.map((item, index) => {
            const disabled = busy || Boolean(item.disabledReason);
            const reasonId = `${menuId}-${item.id}-reason`;
            return (
              <li key={item.id} role="none">
                <button
                  ref={(node) => {
                    itemRefs.current[index] = node;
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-label={item.ariaLabel}
                  aria-disabled={disabled || undefined}
                  aria-describedby={item.disabledReason ? reasonId : undefined}
                  onClick={() => select(item, disabled)}
                  className={`flex w-full flex-col items-start rounded px-3 py-2 text-left text-[14px] leading-5 focus-visible:bg-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-disabled:cursor-not-allowed ${
                    disabled ? "text-[#8A90A8]" : item.destructive ? "text-err-fg hover:bg-soft" : "text-ink hover:bg-soft"
                  }`}
                >
                  {item.label}
                  {item.disabledReason && (
                    <span id={reasonId} className="mt-0.5 text-[13px] leading-[18px] text-warn-fg">
                      {item.disabledReason}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
