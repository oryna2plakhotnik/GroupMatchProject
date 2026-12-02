// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.

export interface MenuState {
  open: boolean;
  active: number;
}

export interface MenuKeyOutcome {
  state: MenuState;
  preventDefault: boolean;
  focusTrigger: boolean;
}

export function menuKey(state: MenuState, _key: string, _itemCount: number): MenuKeyOutcome {
  return { state, preventDefault: false, focusTrigger: false };
}
