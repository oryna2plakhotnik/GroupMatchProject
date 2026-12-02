import type { FileDTO } from "../../api";
import { fileStatusView } from "../../lib/status";
import { useBusy } from "../../lib/useBusy";
import Button from "../../ui/Button";
import Modal from "../../ui/Modal";
import StatusChip from "../../ui/StatusChip";
import { ReplaceButton } from "../ScheduleUpload";

interface Props {
  open: boolean;
  /** Файли розкладів зі статусом FAILED. */
  files: FileDTO[];
  revision: number;
  onClose: () => void;
  onChanged: () => void | Promise<unknown>;
}

/**
 * Неопрацьовані файли розкладів: заміна без повернення на крок 1. Назва файлу — лише нейтральне «Розклад N.xlsx» від
 * сервера (назва студента може містити ПІБ). Видалення файлу контракт не підтримує, тому його немає.
 */
export default function UnprocessedFilesDialog({ open, files, revision, onClose, onChanged }: Props) {
  const busy = useBusy();
  return (
    <Modal open={open} title={`Неопрацьовані файли розкладів (${files.length})`} onRequestClose={onClose}>
      <p className="text-small text-muted">
        Цей файл не вдалося імпортувати автоматично. Ви можете замінити його або додати потрібні групи вручну.
      </p>
      <ul className="mt-3 space-y-3">
        {files.map((file) => (
          <li key={file.id} className="space-y-2 rounded-ctl border border-err-bd bg-err-bg px-3.5 py-3 text-err-fg">
            <p className="text-[14px] font-semibold leading-5">{file.filename}</p>
            <p className="text-small">{file.error?.message ?? "Файл не вдалося опрацювати."}</p>
            <div className="flex flex-wrap items-center gap-3">
              <StatusChip view={fileStatusView(file.status)} />
              <ReplaceButton
                file={file}
                title={file.filename}
                revision={revision}
                busy={busy}
                onReplaced={() => {}}
                onChanged={onChanged}
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button onClick={onClose}>Повернутися до перевірки</Button>
      </div>
    </Modal>
  );
}
