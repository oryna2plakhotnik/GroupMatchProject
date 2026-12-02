// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { CloseDecision } from "../lib/closeDecision";

interface Props {
  decision: Extract<CloseDecision, { kind: "confirm" }> | null;
  labels: string[];
  onStay: () => void;
  onDiscard: () => void;
}

export default function UnsavedChangesDialog(_props: Props) {
  return null;
}
