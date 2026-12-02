// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { ReactNode } from "react";

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  onRequestClose: () => void;
  closeBusy?: boolean;
  /** Куди повернути фокус, якщо елемент, що відкрив вікно, зник. */
  restoreFocusTo?: () => void;
  children: ReactNode;
}

export default function Modal(_props: Props) {
  return null;
}
