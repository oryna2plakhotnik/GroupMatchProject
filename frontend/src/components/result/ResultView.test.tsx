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
  it("COMPLETED / сумісний набір: великого блоку статусу немає (лише мітка в шапці), календар — не особистий план", () => {
    const html = view(compatible);
    expect(html).not.toContain("Це висновок про існування сумісного набору");
    expect(html).not.toContain("Запустити ще раз");
    expect(text(html)).toContain("не є особистим планом");
  });

  it("COMPLETED / немає рішення: великого блоку немає (мітка «Сумісного рішення немає» лише в шапці); категорія — мітка «Перетин» на картці", () => {
    const t = text(view(noSolution));
    expect(t).toContain("Сумісного рішення немає");
    expect(t).not.toContain("За поточних даних немає повної комбінації без накладок");
    expect(t).not.toContain("Запустити ще раз");
    expect(t).toContain("Перетин");
  });

  it("часткові дані: блоку «Частковий аналіз» немає, покриття видно в шапці", () => {
    const t = text(view(partial));
    expect(t).not.toContain("Частковий аналіз");
    expect(t).toContain("Часткове покриття");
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

  it("попередження DTO не виводяться переліком (замість них — шапка «Оцінка сумісності груп»)", () => {
    const t = text(view(noSolution));
    expect(noSolution.details!.warnings.length).toBeGreaterThan(0);
    for (const w of noSolution.details!.warnings) expect(t).not.toContain(w.message);
    expect(t).toContain("Оцінка сумісності груп");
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

describe("ResultView: підсвічена картка дисципліни", () => {
  const cardClass = (html: string, id: string) => html.match(new RegExp(`<article id="discipline-${id}"[^>]*class="([^"]*)"`))?.[1] ?? "";
  const id = compatible.details!.disciplineAnalysis[0].disciplineId;

  it("картка обраної дисципліни має рамку-підсвічення, решта — ні", () => {
    const html = renderToStaticMarkup(
      <ResultView analysis={compatible} onRerun={noop} onCheckState={noop} busy={false} highlightedDisciplineId={id} />,
    );
    expect(cardClass(html, id)).toContain("ring-2");
    for (const d of compatible.details!.disciplineAnalysis.slice(1)) expect(cardClass(html, d.disciplineId)).not.toContain("ring-2");
  });

  it("без підсвічення жодна картка не підсвічена", () => {
    expect(view(compatible)).not.toContain("ring-2");
  });

  it("кожна картка дисципліни клікабельна: має позначку цілі підсвічення, а з клавіатури підсвічення вмикає кнопка в заголовку (рев'ю PR #201 №10)", () => {
    const html = view(compatible);
    for (const d of compatible.details!.disciplineAnalysis) {
      const open = html.match(new RegExp(`<article id="discipline-${d.disciplineId}"[^>]*>`))?.[0] ?? "";
      expect(open).toContain("data-focus-target");
      expect(open).not.toContain('role="button"');
      expect(html).toMatch(new RegExp(`<article id="discipline-${d.disciplineId}"[\\s\\S]*?<h3[^>]*><button[^>]*aria-pressed`));
    }
  });
});
