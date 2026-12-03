import { Fragment } from "react";
import Icon from "./Icon";

export const STEPS = ["Додавання даних", "Перевірка даних", "Аналіз", "Оцінка"] as const;

interface StepperProps {
  /** Поточний крок, 1–4. Пройдені — до нього, наступні — після. */
  current: number;
}

type StepState = "done" | "cur" | "todo";

const stateOf = (n: number, current: number): StepState => (n < current ? "done" : n === current ? "cur" : "todo");

/**
 * Покроковий індикатор: на desktop — чотири кола з підписами, з'єднані лініями (без рамки), на mobile — поточний крок,
 * лічильник «Крок N з 4» і чотири смуги. Відповідність User Journey — у AGENTS.md §1: підписи скорочені,
 * а «Крок N з 4» — лічильник етапів інтерфейсу, не нумерація User Journey (крок 4 «Налаштування» поза MVP).
 * Стан передається не лише кольором: пройдений має позначку, а поточний — `aria-current` і жирний підпис.
 */
export default function Stepper({ current }: StepperProps) {
  const name = STEPS[current - 1];

  return (
    <div className="mx-auto w-full max-w-[1104px]">
      <nav aria-label="Кроки роботи" className="hidden md:block">
        <ol className="flex items-center gap-3">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const state = stateOf(n, current);
            const dot = {
              done: "border-transparent bg-ok-bg text-ok-fg",
              cur: "border-transparent bg-primary text-on-primary",
              todo: "border-line bg-soft text-muted",
            }[state];
            const text = {
              done: "font-medium text-ink",
              cur: "font-semibold text-accent",
              todo: "font-medium text-muted",
            }[state];
            return (
              <Fragment key={label}>
                <li
                  aria-current={state === "cur" ? "step" : undefined}
                  className="flex items-center gap-2.5 whitespace-nowrap text-small"
                >
                  <span
                    className={`inline-grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-semibold leading-none ${dot}`}
                  >
                    {state === "done" ? <Icon name="check" size={14} /> : n}
                  </span>
                  <span className={text}>
                    {label}
                    {state === "done" && <span className="sr-only"> (пройдено)</span>}
                  </span>
                </li>
                {n < STEPS.length && (
                  // Лінія між кроками лише оформлення: стан уже передано позначкою, підписом і aria-current.
                  <li
                    aria-hidden="true"
                    data-step-connector={n < current ? "done" : "todo"}
                    className={`h-px min-w-6 flex-1 ${n < current ? "bg-ok-fg" : "bg-line"}`}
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
        className="flex flex-col gap-3 rounded-card border border-line bg-card px-4 py-3 md:hidden"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2.5 text-[14px] font-semibold leading-5">
            <span className="inline-grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold leading-none text-on-primary">
              {current}
            </span>
            {name}
          </span>
          <span className="text-small text-muted">
            Крок {current} з {STEPS.length}
          </span>
        </div>
        <div className="flex gap-1" aria-hidden="true">
          {STEPS.map((label, i) => {
            const bar = { done: "bg-ok-fg", cur: "bg-primary", todo: "bg-soft" }[stateOf(i + 1, current)];
            return <i key={label} className={`h-1 flex-1 rounded-sm ${bar}`} />;
          })}
        </div>
      </div>
    </div>
  );
}
