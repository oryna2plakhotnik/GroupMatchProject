import Button from "../../ui/Button";

interface Props {
  /** Експорт зараз недоступний (немає завершеного аналізу чинної редакції). */
  disabled: boolean;
  /** Звіт формується. */
  saving: boolean;
  /** Причина недоступності експорту; `null`, коли експорт доступний. */
  blockedMessage: string | null;
  onDownload: () => void;
}

/**
 * Кнопка «Завантажити HTML-звіт» у шапці результату, вирівняна по правому краю. Блок статичний: повідомлення про
 * результат показує `ReportNotice` окремо, тож після завантаження кнопка не міняє вигляду й не рухається.
 */
export default function ReportAction({ disabled, saving, blockedMessage, onDownload }: Props) {
  return (
    <div className="flex flex-col items-end gap-2 sm:w-72">
      <Button icon="download" disabled={disabled || saving} onClick={onDownload}>
        {saving ? "Формуємо звіт…" : "Завантажити HTML-звіт"}
      </Button>
      {blockedMessage && <p className="text-right text-small text-muted">{blockedMessage}</p>}
    </div>
  );
}
