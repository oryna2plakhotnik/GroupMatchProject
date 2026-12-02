// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { MenuAction } from "../lib/menuActions";

export interface MenuItem extends MenuAction {
  onSelect: () => void;
}

interface Props {
  id: string;
  label: string;
  items: MenuItem[];
  busy?: boolean;
  defaultOpen?: boolean;
}

export default function Menu(_props: Props) {
  return null;
}
