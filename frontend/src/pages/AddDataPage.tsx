import { Link, Navigate } from "react-router-dom";
import ErrorNote from "../components/ErrorNote";
import InpUpload from "../components/InpUpload";
import PrivacyNote from "../components/PrivacyNote";
import { isInpReady } from "../lib/status";
import { useInput } from "../lib/useInput";
import Button, { buttonClass } from "../ui/Button";
import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/** Крок 1: додавання даних. Зараз лише ІНП (US-04, US-05.1); розклади — заглушка. */
export default function AddDataPage() {
  const { sessionId, input, refresh } = useInput();

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending) return <p className="text-muted">Завантажуємо дані…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;

  const { data, meta } = input.data;
  const inpFile = data.files.find((f) => f.sourceType === "INP");
  const ready = isInpReady(inpFile?.status);

  return (
    <div className="space-y-7">
      <div className="space-y-1.5">
        <h1 className="text-h1">Додайте дані</h1>
        <p className="text-body text-muted">Почніть з індивідуального навчального плану. Розклади додаються наступними.</p>
      </div>

      <Stepper current={1} />

      {!inpFile && <PrivacyNote />}

      <InpUpload file={inpFile} revision={meta.inputRevision} onChanged={refresh} />

      <Card dashed className="space-y-2">
        <div className="flex items-center gap-3">
          <h2 className="text-h3 text-neu-fg">Розклади (XLSX, DOCX)</h2>
          <Chip tone="neu">Заглушка</Chip>
        </div>
        <p className="text-small text-muted">Додавання розкладів і зіставлення з ІНП з’являться в наступній версії.</p>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <p className="text-small text-muted">
          {ready
            ? "Далі: перевірка розпізнаних дисциплін."
            : "Далі: перевірка розпізнаних дисциплін. Кнопка стане активною після опрацювання ІНП."}
        </p>
        {ready ? (
          <Link to="/check" className={buttonClass({ variant: "primary" })}>
            Перейти до перевірки
            <Icon name="arrow-right" />
          </Link>
        ) : (
          <Button disabled iconRight="arrow-right">
            Перейти до перевірки
          </Button>
        )}
      </div>
    </div>
  );
}
