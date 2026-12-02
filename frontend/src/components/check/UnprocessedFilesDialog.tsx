// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { FileDTO } from "../../api";

interface Props {
  open: boolean;
  files: FileDTO[];
  revision: number;
  onClose: () => void;
  onChanged: () => void | Promise<unknown>;
}

export default function UnprocessedFilesDialog(_props: Props) {
  return null;
}
