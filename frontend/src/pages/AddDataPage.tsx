import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import DataPrepGuide from "../components/DataPrepGuide";
import ErrorNote from "../components/ErrorNote";
import InpUpload from "../components/InpUpload";
import PrivacyNote from "../components/PrivacyNote";
import ScheduleUpload from "../components/ScheduleUpload";
import { demoBannerVisible, fileSnapshot } from "../lib/demoData";
import { isInpReady } from "../lib/status";
import { useInput } from "../lib/useInput";
import Alert from "../ui/Alert";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import Stepper from "../ui/Stepper";

/** Крок 1: додавання даних — ІНП і розклади (US-04, US-05.1). Перехід до перевірки залежить лише від ІНП (US-05.2). */
export default function AddDataPage() {
  const { sessionId, input, refresh } = useInput();
  const location = useLocation();
  const navigate = useNavigate();
  // Банер показується один раз: стан історії переживає перезавантаження, тому після показу його очищено.
  const [isDemo] = useState(() => (location.state as { demo?: boolean } | null)?.demo === true);
  useEffect(() => {
    if (isDemo) navigate(location.pathname, { replace: true, state: null });
  }, [isDemo, location.pathname, navigate]);
  // Знімок файлів одразу після демо: після заміни чи видалення файла банер ховається.
  const [demoSnapshot, setDemoSnapshot] = useState<string | null>(null);
  const loadedFiles = input.data?.data.files;
  useEffect(() => {
    if (isDemo && demoSnapshot === null && loadedFiles) setDemoSnapshot(fileSnapshot(loadedFiles));
  }, [isDemo, demoSnapshot, loadedFiles]);

  if (!sessionId) return <Navigate to="/" replace />;
  if (input.isPending) return <p className="text-muted">Завантажуємо дані…</p>;
  if (input.error || !input.data) return <ErrorNote error={input.error} />;

  const { data, meta } = input.data;
  const inpFile = data.files.find((f) => f.sourceType === "INP");
  const ready = isInpReady(inpFile?.status);

  const schedulesCount = data.files.filter((f) => f.sourceType === "SCHEDULE").length;
  // Початковий стан (нічого не завантажено): картки однакової висоти. Далі кожна має висоту за своїм вмістом.
  const initial = !inpFile && schedulesCount === 0;

  return (
    <div className="flex w-full flex-1 flex-col space-y-6">
      <Stepper current={1} />

      <div className="mx-auto w-full max-w-[848px] space-y-4">
        <div className="space-y-1.5">
          <h1 className="text-h1">Додайте ІНП та файли розкладів</h1>
          <p className="text-body text-muted">
            Сервіс розпізнає ваші дисципліни та зіставить їх із розкладами факультетів. Персональні дані з ІНП не
            зберігаються.
          </p>
        </div>

        {demoBannerVisible(isDemo, demoSnapshot, data.files) && (
          <Alert tone="info" title="Завантажено демо-дані">
            Це знеособлені зразки ІНП і розкладу, а не ваші дані. Перевірте розпізнане й запустіть аналіз самостійно.
          </Alert>
        )}

        {/* До першого завантаження: що зчитується, для чого й як довго зберігається (US-02). Згорнуто за замовчуванням. */}
        <PrivacyNote />

        <div className={`grid gap-4 md:grid-cols-2 ${initial ? "items-stretch" : "items-start"}`}>
          <InpUpload file={inpFile} revision={meta.inputRevision} onChanged={refresh} />
          <ScheduleUpload files={data.files} revision={meta.inputRevision} inpReady={ready} onChanged={refresh} />
        </div>

        {/* Закріплена внизу вікна: кнопка переходу під рукою, навіть коли список файлів довгий. */}
        <div className="gm-sticky-bar sticky bottom-0 z-10 -mx-4 flex items-center justify-end bg-page px-4 py-2 md:-mx-6 md:px-6">
          {ready ? (
            <Link to="/check" className={buttonClass({ variant: "primary" })}>
              Перейти до перевірки
              <Icon name="arrow-right" />
            </Link>
          ) : (
            <>
              <Button disabled iconRight="arrow-right" aria-describedby="next-step-hint">
                Перейти до перевірки
              </Button>
              {/* Причину неактивної кнопки бачать лише користувачі допоміжних технологій. */}
              <span id="next-step-hint" className="sr-only">
                Кнопка стане активною після опрацювання ІНП.
              </span>
            </>
          )}
        </div>

        {/* Довідка під основною дією: згорнута за замовчуванням. */}
        <DataPrepGuide collapsible />
      </div>
    </div>
  );
}
