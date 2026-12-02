// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { PeriodDTO } from "../api";

interface ContentProps {
  period: PeriodDTO;
  revision: number;
  onChanged: () => void | Promise<unknown>;
}

export function WeeksEditorContent(_props: ContentProps) {
  return null;
}

export default function WeeksEditor(_props: ContentProps & { slot: HTMLElement | null }) {
  return null;
}
