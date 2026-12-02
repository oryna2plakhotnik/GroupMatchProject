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

  it("COMPLETED / немає рішення: «Сумісного рішення немає»; локальна категорія — мітка «Перетин» на картці", () => {
    const t = text(view(noSolution));
    expect(t).toContain("Сумісного рішення немає");
    expect(t).toContain("Перетин");
  });

  it("часткові дані: «Частковий аналіз» (межі висновку — у верхньому блоці сторінки)", () => {
    const t = text(view(partial));
    expect(t).toContain("Частковий аналіз");
    expect(t).toContain("Висновки стосуються лише перевіреної частини");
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

describe("ResultView: картки дисциплін", () => {
  it("картка показує коротку мітку категорії; пояснень, замін і пакетів на ній немає", () => {
    const t = text(view(noSolution));
    for (const d of noSolution.details!.disciplineAnalysis) expect(t).not.toContain(d.explanation);
    expect(t).not.toContain("Приклад перевіреного пакета");
    expect(t).not.toContain("Докладніше");
    expect(t).not.toMatch(/мінімальн|єдиний пакет|неминуч[ийа] пакет/i);
  });

  it("підпис картки містить кількість груп (foundGroupCount)", () => {
    const t = text(view(compatible));
    expect(compatible.details!.disciplineAnalysis[0].foundGroupCount).toBeGreaterThan(0);
    expect(t).toMatch(/· \d+ (група|групи|груп)/);
  });

  it("попередження DTO показуються через message", () => {
    expect(text(view(noSolution))).toContain(noSolution.details!.warnings[0].message);
  });
});

describe("ResultView: перетини", () => {
  it("розрізняє неминучий перетин, той що можна уникнути, і не встановлений; ALTERNATIVE_GROUPS — окремою міткою", () => {
    const t = text(view(noSolution));
    expect(t).toContain("Неминучий");
    expect(t).toContain("Можна уникнути");
    expect(t).toContain("Не встановлено");
    expect(t).not.toContain("Перетин при поєднанні цих груп");
  });
});
