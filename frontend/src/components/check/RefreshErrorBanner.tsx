import { ApiError } from "../../api";
import { uniqueByMessage } from "../../lib/errorDetails";
import Alert from "../../ui/Alert";
import Button from "../../ui/Button";

interface Props {
  error: unknown;
  onRetry: () => void;
}

/**
 * Збій фонового оновлення: один блок із причиною й повтором. Закриття вручну немає: банер зникає,
 * щойно оновлення вдалось. Незбережені зміни форм не втрачаються, тож це не блокує роботу.
 */
export default function RefreshErrorBanner({ error, onRetry }: Props) {
  const apiError = error instanceof ApiError ? error : null;
  const reason = apiError?.message ?? "Не вдалося виконати дію.";
  return (
    // Банер з'являється динамічно: `role="alert"` — щоб екранний зчитувач оголосив збій (як у ErrorNote).
    <div role="alert">
      <Alert
        tone="warn"
        title="Не вдалося оновити дані"
        action={
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Спробувати ще раз
          </Button>
        }
      >
        <p>{reason}</p>
        {apiError && apiError.details.length > 0 && (
          <ul className="mt-1 list-disc pl-[18px]">
            {uniqueByMessage(apiError.details).map((d) => (
              <li key={d.message}>{d.message}</li>
            ))}
          </ul>
        )}
        {apiError?.code === "INPUT_REVISION_MISMATCH" && <p className="mt-1">Дані оновлено — перевірте їх і повторіть дію.</p>}
        <p>Показано останній відомий стан. Незбережені зміни не втрачено: повторіть дію, коли з'єднання відновиться.</p>
      </Alert>
    </div>
  );
}
