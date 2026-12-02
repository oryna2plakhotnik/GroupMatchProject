// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.

export interface ClickLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}

export function shouldIntercept(_event: ClickLike): boolean {
  return false;
}
