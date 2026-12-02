import type { AnalysisScope } from "../api";
import type { RunErrorView } from "../lib/analysisView";
import Alert from "../ui/Alert";
import Button from "../ui/Button";

interface Props {
  /** `planListConfirmed` з `InputDTO`: єдина передумова, яку перевіряє frontend (§6.1); решту — backend. */
  planListConfirmed: boolean;
  scope: AnalysisScope;
  busy: boolean;
  error: RunErrorView | null;
  /** Запуск із заданим `scope`; без аргумента — із рекомендованим. */
  onRun: (scope?: AnalysisScope) => void;
  /** Повторна перевірка стану через `GET /analysis` (для `ANALYSIS_IN_PROGRESS`). */
  onCheckState?: () => void;
  /** Нижня панель: лише кнопка й помилки запуску, підказки показує сама панель. */
  variant?: "panel" | "bar";
  /** Підпис кнопки (за замовчуванням «Запустити аналіз»). */
  label?: string;
}

/** Кнопка «Запустити аналіз» із підказками й помилками запуску (epics/05 §6.1). */
export default function RunAnalysisPanel({
  planListConfirmed,
  scope,
  busy,
  error,
  onRun,
  onCheckState,
  variant = "panel",
  label = "Запустити аналіз",
}: Props) {
  const errorAlert = error && (
    <Alert tone={error.action === "CHECK_STATE" || error.action === "OFFER_PARTIAL" ? "warn" : "err"}>
      <p>{error.message}</p>
      {error.action === "OFFER_PARTIAL" && (
        <Button className="mt-2" size="sm" variant="secondary" disabled={busy} onClick={() => onRun("VERIFIED_SUBSET")}>
          Запустити частковий аналіз
        </Button>
      )}
      {error.action === "CHECK_STATE" && (
        <Button className="mt-2" size="sm" variant="secondary" disabled={busy} onClick={onCheckState}>
          Перевірити стан
        </Button>
      )}
    </Alert>
  );

  if (variant === "bar") {
    // Нижня панель: підказки показує сама панель; помилка запуску з'являється над кнопкою й лишається видимою.
    return (
      <div className="relative">
        <Button icon="play" disabled={!planListConfirmed || busy} onClick={() => onRun()}>
          {label}
        </Button>
        {errorAlert && <div className="absolute bottom-full right-0 mb-2 w-[min(520px,90vw)]">{errorAlert}</div>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Button block icon="play" disabled={!planListConfirmed || busy} onClick={() => onRun()}>
        {label}
      </Button>
      {!planListConfirmed && <p className="text-small text-muted">Підтвердьте перелік дисциплін, щоб запустити аналіз.</p>}
      {planListConfirmed && scope === "VERIFIED_SUBSET" && (
        <p className="text-small text-muted">
          Дані неповні: результат матиме часткове покриття й стосуватиметься лише перевіреної частини.
        </p>
      )}
      {errorAlert}
    </div>
  );
}
