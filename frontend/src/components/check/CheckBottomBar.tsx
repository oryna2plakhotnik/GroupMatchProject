// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { ReactNode } from "react";
import type { BarView } from "../../lib/bottomBar";

interface Props {
  view: BarView;
  onOpenFiles: () => void;
  leading: ReactNode;
  actions: ReactNode;
}

export default function CheckBottomBar(_props: Props) {
  return null;
}
