import type { Neighbours } from "../../lib/disciplineList";

interface Props {
  nav: Neighbours | null;
  onSelect: (id: string) => void;
}

/** Скелет (PR-A, S): без поведінки. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function DisciplineNav(_props: Props) {
  return null;
}
