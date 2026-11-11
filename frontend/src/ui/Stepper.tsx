import { Fragment } from "react";
import Icon from "./Icon";

export const STEPS = ["Додавання даних", "Перевірка даних", "Аналіз", "Оцінка", "Збереження звіту"] as const;

interface StepperProps {
  /** Поточний крок, 1–5. Пройдені — до нього, наступні — після. */
  current: number;
}

/**
 * Покроковий індикатор: на desktop — п'ять кіл зі з'єднувачами, на mobile — компактний «Крок N з 5».
 * Відповідність User Journey — у AGENTS.md §1: підписи скорочені, а «Крок N з 5» — лічильник етапів
 * інтерфейсу, не нумерація User Journey (крок 4 «Налаштування» поза MVP).
 */
export default function Stepper({ current }: StepperProps) {
  const name = STEPS[current - 1];
  const next = STEPS[current];

  return (
    <>
      <nav aria-label="Кроки роботи" className="hidden rounded-card border border-line bg-white px-6 py-4 md:block">
        <ol className="flex items-center gap-4">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const state = n < current ? "done" : n === current ? "cur" : "todo";
            const dot = {
              done: "border-accent bg-accent text-white",
              cur: "border-accent bg-white text-accent",
              todo: "border-line-strong bg-white text-muted",
            }[state];
            const text = {
              done: "font-medium text-ink",
              cur: "font-semibold text-ink",
              todo: "font-medium text-muted",
            }[state];
            return (
              <Fragment key={label}>
                <li
                  aria-current={state === "cur" ? "step" : undefined}
                  className="flex items-center gap-2.5 whitespace-nowrap text-[14px] leading-5"
                >
                  <span
                    className={`inline-grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-[13px] font-semibold leading-none ${dot}`}
                  >
                    {state === "done" ? <Icon name="check" size={14} /> : n}
                  </span>
                  <span className={text}>
                    {label}
                    {state === "done" && <span className="sr-only"> (пройдено)</span>}
                  </span>
                </li>
                {/* З'єднувачі однакової довжини: окремі гнучкі елементи між кроками, а не частина підпису. */}
                {n < STEPS.length && (
                  <li
                    aria-hidden="true"
                    role="presentation"
                    className={`h-0.5 min-w-4 flex-1 ${n < current ? "bg-accent" : "bg-line"}`}
                  />
                )}
              </Fragment>
            );
          })}
        </ol>
      </nav>

      <div
        role="group"
        aria-label={`Крок ${current} з ${STEPS.length}: ${name}`}
        className="flex flex-col gap-2.5 rounded-card border border-line bg-white px-4 py-3 md:hidden"
      >
        <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
          <span>
            Крок {current} з {STEPS.length}
          </span>
          {next && <span>Далі: {next}</span>}
        </div>
        <p className="text-[14px] font-semibold leading-5">{name}</p>
        <div className="flex gap-1" aria-hidden="true">
          {STEPS.map((label, i) => (
            <i key={label} className={`h-1 flex-1 rounded-sm ${i < current ? "bg-accent" : "bg-line"}`} />
          ))}
        </div>
      </div>
    </>
  );
}
