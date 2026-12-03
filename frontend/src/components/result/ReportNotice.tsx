import type { SaveNote } from "../../report/reportFlow";

interface Props {
  note: SaveNote;
  onDismiss: () => void;
}

/** Скелет (PR2, S): без поведінки. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function ReportNotice(_props: Props) {
  return null;
}
