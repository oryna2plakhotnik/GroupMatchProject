import { ApiError } from "../../api";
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
  const reason = error instanceof ApiError ? error.message : "Не вдалося виконати дію.";
  return (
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
      <p>Показано останній відомий стан. Незбережені зміни не втрачено: повторіть дію, коли з'єднання відновиться.</p>
    </Alert>
  );
}
