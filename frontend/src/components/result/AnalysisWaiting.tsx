import Card from "../../ui/Card";
import Icon from "../../ui/Icon";
import type { RunPhase } from "../../lib/runAnalysis";

/** Після цього часу очікування підписується як «триває довше, ніж зазвичай» (не помилка й не зупинка). */
const LONG_WAIT_SECONDS = 30;

const STEPS = [
  "Об’єднуємо ІНП і розклади в один календар усіх занять",
  "Перевіряємо накладки між групами різних дисциплін",
  "Шукаємо сумісні групи й допустимі альтернативи",
];

interface Props {
  phase: RunPhase;
  /** Клієнтський лічильник від відправлення `POST`; включає мережу, тож не означає «залишилось». */
  elapsedSeconds: number;
}

/**
 * Екран очікування (epics/05 §6.2): без відсотків і «виконаних етапів» — сервер не звітує про хід обчислення (ADR-0006).
 * Холодний старт сервера показано окремо від часу обчислення.
 */
export default function AnalysisWaiting({ phase, elapsedSeconds }: Props) {
  const starting = phase === "STARTING";
  return (
    <div role="status" aria-live="polite">
      <Card className="space-y-6 p-5 md:p-8">
        <h2 className="text-[24px] font-semibold leading-8 tracking-tight md:text-[28px] md:leading-9">
          {starting ? "Сервер запускається" : "Виконуємо аналіз"}
        </h2>

        <div aria-hidden="true" className="relative h-1.5 overflow-hidden rounded-full bg-soft">
          <i className="absolute inset-y-0 left-0 w-[38%] animate-gm-slide rounded-full bg-primary motion-reduce:hidden" />
        </div>

        {starting ? (
          <p className="text-small text-muted">
            Сервер після простою прокидається — це займає трохи часу й не входить у час обчислення.
          </p>
        ) : (
          <div className="space-y-2.5">
            <p className="font-mono text-small">Минуло: {elapsedSeconds} с</p>
            <p className="text-small text-muted">Обчислення обмежене 15 секундами.</p>
            {elapsedSeconds >= LONG_WAIT_SECONDS && (
              <p className="text-small text-warn-fg">
                Очікування триває довше, ніж зазвичай. Аналіз не зупинено; якщо відповіді не буде, перевіримо стан на сервері.
              </p>
            )}
            <p className="pt-1 text-small font-semibold">Що відбувається</p>
            <ul className="space-y-1.5">
              {STEPS.map((step) => (
                <li key={step} className="flex items-start gap-2.5 text-small">
                  <Icon name="dashed" className="mt-0.5 text-muted" />
                  {step}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}
