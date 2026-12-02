// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { ReactNode } from "react";

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  restoreFocusTo?: () => void;
  children: ReactNode;
}

export default function GuardedModal(_props: Props) {
  return null;
}
