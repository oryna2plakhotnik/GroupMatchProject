import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  compatible,
  failedInterrupted,
  failedInternal,
  noSolution,
  partial,
  running,
  timedOut,
  timedOutSetFound,
} from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultView from "./ResultView";

// Сторінка результату на фікстурах (epics/05 §6.4–§6.5). Рендер у рядок; тексти беруться з DTO дослівно.

const noop = () => {};
const view = (analysis: AnalysisDTO) =>
  renderToStaticMarkup(<ResultView analysis={analysis} onRerun={noop} onCheckState={noop} busy={false} />);
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ResultView: стани", () => {
  it("COMPLETED / сумісний набір: «Сумісний вибір знайдено», календар — не особистий план", () => {
    const html = view(compatible);
    expect(html).toContain("Сумісний вибір знайдено");
    expect(text(html)).toContain("не є особистим планом");
  });

  it("COMPLETED / немає рішення: «Сумісного рішення немає»; локальні категорії з суфіксом П-1", () => {
    const t = text(view(noSolution));
    expect(t).toContain("Сумісного рішення немає");
    expect(t).toContain("Немає безконфліктного варіанта — локально за П-1");
    expect(t).toContain("Немає груп без накладок");
  });

  it("часткові дані: «Частковий аналіз» і позначка «лише для перевіреної частини»", () => {
    const t = text(view(partial));
    expect(t).toContain("Частковий аналіз");
    expect(t).toContain("лише для перевіреної частини");
  });

  it("TIMED_OUT: «Не вдалося завершити аналіз», без категорій, є «Запустити ще раз»", () => {
    const t = text(view(timedOut));
    expect(t).toContain("Не вдалося завершити аналіз");
    expect(t).toContain("Запустити ще раз");
    expect(t).not.toContain("Єдина сумісна група");
  });

  it("TIMED_OUT з доведеним набором: окремо «Сумісний набір існує, категоризацію не завершено»", () => {
    expect(text(view(timedOutSetFound))).toContain("Сумісний набір існує, категоризацію не завершено");
  });

  it("FAILED: текст помилки з DTO й повтор", () => {
    const t = text(view(failedInternal));
    expect(t).toContain(failedInternal.error!.message);
    expect(t).toContain("Запустити ще раз");
    expect(text(view(failedInterrupted))).toContain(failedInterrupted.error!.message);
  });

  it("RUNNING: «Аналіз уже виконується» і «Перевірити стан» (без автоопитування)", () => {
    const t = text(view(running));
    expect(t).toContain("Аналіз уже виконується");
    expect(t).toContain("Перевірити стан");
  });
});

describe("ResultView: категорії, заміни, пакети", () => {
  it("пояснення дисциплін виводяться дослівно з DTO", () => {
    const t = text(view(noSolution));
    for (const d of noSolution.details!.disciplineAnalysis) expect(t).toContain(d.explanation);
  });

  it("admissibleGroupCount показується лише коли не null", () => {
    const withNull: AnalysisDTO = {
      ...compatible,
      details: {
        ...compatible.details!,
        disciplineAnalysis: compatible.details!.disciplineAnalysis.map((d, i) => (i === 0 ? { ...d, admissibleGroupCount: null } : d)),
      },
    };
    expect(text(view(withNull))).toContain("Знайдено груп");
    expect(text(view(compatible))).toContain("Допустимих груп");
  });

  it("SINGLE: показано «з → на», умови й пояснення", () => {
    const t = text(view(noSolution));
    const ctx = noSolution.details!.groupCategories.find((g) => g.singleReplacement)!.singleReplacement!;
    expect(t).toContain("Г1 → Г2");
    expect(t).toContain("Дисципліна А: А1");
    expect(t).toContain(ctx.explanation);
  });

  it("пакет: усі changes, conditions, remainingConflicts, підпис «Приклад перевіреного пакета»", () => {
    const t = text(view(noSolution));
    expect(t).toContain("Приклад перевіреного пакета");
    expect(t).toContain("Дисципліна В: В1 → В2");
    expect(t).toContain("Дисципліна Г: Г1 → Г2");
    expect(t).toContain("Умовне пояснення: лекції А1 і Б1 лишаються в конфлікті.");
    expect(t).not.toMatch(/мінімальн|єдиний пакет|неминуч[ийа] пакет/i);
  });

  it("попередження DTO показуються через message", () => {
    expect(text(view(noSolution))).toContain(noSolution.details!.warnings[0].message);
  });
});

describe("ResultView: перетини", () => {
  it("показує всі три значення isInevitable й не подає ALTERNATIVE_GROUPS як конфлікт", () => {
    const t = text(view(noSolution));
    expect(t).toContain("Неминуча за перевіреними даними");
    expect(t).toContain("Можна уникнути іншим поєднанням");
    expect(t).toContain("Неминучість не встановлено");
    expect(t).toContain("Перетин при поєднанні цих груп");
  });
});
