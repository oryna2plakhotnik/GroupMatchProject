import { Link, Navigate } from "react-router-dom";
import AnalysisWaiting from "../components/AnalysisWaiting";
import ErrorNote from "../components/ErrorNote";
import { isInpReady } from "../lib/status";
import { useInput } from "../lib/useInput";
import Alert from "../ui/Alert";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/**
 * Крок 3: аналіз. ЗАГЛУШКА: нічого не обчислює й не звертається до сервера аналізу
 * (єдиний запит — GET /input через useInput). Справжній аналіз — Епік 5.
 */
export default function AnalysisPage() {
  const { sessionId, input } = useInput();

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending) return <p className="text-muted">Завантажуємо дані…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;

  const inpFile = input.data.data.files.find((f) => f.sourceType === "INP");
  // Без опрацьованого ІНП аналізувати нічого: повертаємо на крок 1.
  if (!inpFile || !isInpReady(inpFile.status)) return <Navigate to="/add" replace />;

  return (
    <div className="mx-auto w-full max-w-[848px] space-y-6">
      <h1 className="sr-only">Виконуємо аналіз</h1>

      <Stepper current={3} />

      <Alert tone="warn" title="Заглушка">
        Аналіз ще не підключено: запуск нічого не обчислює. Нижче показано екран очікування за затвердженим дизайном.
      </Alert>

      <div className="mx-auto w-full max-w-[576px]">
        <AnalysisWaiting />
      </div>

      <Link to="/check" className={buttonClass({ variant: "secondary" })}>
        <Icon name="arrow-left" />
        Повернутися до перевірки даних
      </Link>
    </div>
  );
}
