import type { SaveNote } from "../../report/reportFlow";
import Alert from "../../ui/Alert";

interface Props {
  note: SaveNote;
  onDismiss: () => void;
}

/**
 * Повідомлення про завантаження звіту: банер над індикатором із кнопкою закриття. Успіх анонсується ввічливо
 * (`role="status"`), попередження й помилки — як звичайний `Alert` (помилка — `role="alert"`).
 */
export default function ReportNotice({ note, onDismiss }: Props) {
  return (
    <div role={note.tone === "ok" ? "status" : undefined}>
      <Alert
        tone={note.tone}
        title={note.title}
        action={
          <button
            type="button"
            aria-label="Закрити повідомлення"
            onClick={onDismiss}
            className="-my-1 -mr-2 grid h-7 w-7 shrink-0 place-items-center rounded text-[18px] leading-none hover:bg-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span aria-hidden="true">×</span>
          </button>
        }
      >
        <p>{note.text}</p>
      </Alert>
    </div>
  );
}
