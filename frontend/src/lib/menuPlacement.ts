// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.

export interface TriggerRect {
  top: number;
  bottom: number;
  right: number;
}

export type MenuPlacement = { top: number; right: number } | { bottom: number; right: number };

export function menuPlacement(
  _rect: TriggerRect,
  _viewport: { width: number; height: number },
  _itemCount: number,
): MenuPlacement {
  return { top: 0, right: 0 };
}
