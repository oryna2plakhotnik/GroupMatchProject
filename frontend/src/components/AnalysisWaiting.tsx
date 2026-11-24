import Card from "../ui/Card";
import Chip from "../ui/Chip";
import Icon from "../ui/Icon";

const PLANNED_STEPS = [
  "Об’єднуємо ІНП і розклади в один календар усіх занять",
  "Перевіряємо накладки між групами різних дисциплін",
  "Шукаємо сумісні групи й допустимі альтернативи",
];

/**
 * Картка очікування результату аналізу. Нічого не обчислює й не показує прогресу:
 * без відсотків, лічильника часу й виконаних пунктів. Позначку «Заглушка» ставить сторінка-власник,
 * щоб картку можна було повторно використати зі справжнім аналізом (Епік 5).
 */
export default function AnalysisWaiting() {
  return (
    // Card не приймає aria-атрибути, тому область стану — зовнішня обгортка.
    <div role="status" aria-live="polite">
      <Card className="space-y-6 p-5 md:p-8">
        <div className="flex items-center gap-3.5">
          <Icon name="spinner" size={32} className="text-accent" />
          <div className="space-y-1">
            <h2 className="text-h2">Очікуємо результат аналізу</h2>
            <Chip tone="neu">Заглушка</Chip>
          </div>
        </div>

        <div aria-hidden="true" className="relative h-2 overflow-hidden rounded bg-bar">
          <i className="absolute inset-y-0 w-[38%] animate-gm-slide rounded bg-accent motion-reduce:hidden" />
        </div>

        <div className="space-y-2.5 border-t border-line pt-5">
          <p className="text-small font-semibold">Що відбуватиметься після підключення</p>
          <ul className="space-y-1.5">
            {PLANNED_STEPS.map((step) => (
              <li key={step} className="flex items-start gap-2.5 text-small">
                <Icon name="dashed" className="mt-0.5 text-muted" />
                {step}
              </li>
            ))}
          </ul>
          <p className="pt-1 text-small text-muted">
            Аналіз охоплює всі дисципліни ІНП обраного семестру й не використовує особистих побажань.
          </p>
        </div>
      </Card>
    </div>
  );
}
