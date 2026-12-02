// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { DisciplineDTO } from "../../api";
import type { ListFilter } from "../../lib/disciplineList";

interface Props {
  items: DisciplineDTO[];
  selectedId: string | null;
  filter: ListFilter;
  counts: { all: number; attention: number; complete: number };
  progress: { complete: number; total: number };
  onSelect: (id: string) => void;
  onFilter: (filter: ListFilter) => void;
}

export default function DisciplineList(_props: Props) {
  return null;
}
