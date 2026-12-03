import type { SaveNote } from "../../report/reportFlow";
import Alert from "../../ui/Alert";
import Button from "../../ui/Button";

interface Props {
  /** Експорт зараз недоступний (немає завершеного аналізу чинної редакції). */
  disabled: boolean;
  /** Звіт формується. */
  saving: boolean;
  /** Причина недоступності експорту; `null`, коли експорт доступний. */
  blockedMessage: string | null;
  /** Повідомлення про результат завантаження. */
  note?: SaveNote | null;
  onDownload: () => void;
}

/**
 * Кнопка «Завантажити HTML-звіт» у шапці результату з повідомленнями, вирівняна по правому краю. Блок має сталу ширину на `sm+`: без неї довге
 * повідомлення розширювало б блок, він переносився б під чипи, і кнопка «стрибала» б ліворуч.
 */
export default function ReportAction({ disabled, saving, blockedMessage, note, onDownload }: Props) {
  return (
    <div className="flex flex-col items-end gap-2 sm:w-72">
      <Button disabled={disabled || saving} onClick={onDownload}>
        {saving ? "Формуємо звіт…" : "Завантажити HTML-звіт"}
      </Button>
      {blockedMessage && <p className="text-right text-small text-muted">{blockedMessage}</p>}
      {note && <Alert tone={note.tone}>{note.text}</Alert>}
    </div>
  );
}
