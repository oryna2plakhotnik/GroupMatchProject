// Клавіатурна поведінка кнопки з меню за шаблоном WAI-ARIA «Menu Button». Чиста функція: DOM і фокус — у ui/Menu.

export interface MenuState {
  open: boolean;
  /** Індекс активного пункту; -1 — жодного. */
  active: number;
}

export interface MenuKeyOutcome {
  state: MenuState;
  preventDefault: boolean;
  /** Повернути фокус на тригер (Esc). */
  focusTrigger: boolean;
}

const CLOSED: MenuState = { open: false, active: -1 };

/**
 * Що робити з клавішею. У закритому меню відкривають лише стрілки (Enter і пробіл відкриває сам клік по кнопці).
 * У відкритому: стрілки циклічно, Home/End, Esc закриває з поверненням фокуса, Tab закриває без блокування.
 */
export function menuKey(state: MenuState, key: string, itemCount: number): MenuKeyOutcome {
  const unchanged: MenuKeyOutcome = { state, preventDefault: false, focusTrigger: false };
  if (itemCount === 0) return unchanged;
  const moveTo = (active: number): MenuKeyOutcome => ({
    state: { open: true, active },
    preventDefault: true,
    focusTrigger: false,
  });

  if (!state.open) {
    if (key === "ArrowDown") return moveTo(0);
    if (key === "ArrowUp") return moveTo(itemCount - 1);
    return unchanged;
  }
  switch (key) {
    case "ArrowDown":
      return moveTo(state.active < 0 ? 0 : (state.active + 1) % itemCount);
    case "ArrowUp":
      return moveTo(state.active <= 0 ? itemCount - 1 : state.active - 1);
    case "Home":
      return moveTo(0);
    case "End":
      return moveTo(itemCount - 1);
    case "Escape":
      return { state: CLOSED, preventDefault: true, focusTrigger: true };
    case "Tab":
      return { state: CLOSED, preventDefault: false, focusTrigger: false };
    default:
      return unchanged;
  }
}
