// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.

export interface CheckViewInput {
  pending: boolean;
  hasData: boolean;
  hasError: boolean;
  inpReady: boolean;
  runnerBusy: boolean;
}

export interface CheckView {
  kind: "loading" | "error" | "redirect" | "waiting" | "page";
  refreshError: boolean;
}

export function checkView(_input: CheckViewInput): CheckView {
  return { kind: "error", refreshError: false };
}
