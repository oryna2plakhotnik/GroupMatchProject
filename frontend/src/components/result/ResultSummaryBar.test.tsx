import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compatible, noSolution, partial, partialNoSolution, running } from "../../dev/fixtures/analysis";
import type { AnalysisDTO } from "../../api";
import ResultSummaryBar from "./ResultSummaryBar";

const text = (a: AnalysisDTO) => renderToStaticMarkup(<ResultSummaryBar analysis={a} />).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ResultSummaryBar", () => {
  it("заголовок і мітка покриття «N з M»; без перемикача тижнів", () => {
    const t = text(noSolution);
    expect(t).toContain("Оцінка сумісності груп");
    expect(t).toMatch(/(Повне|Часткове) покриття \(\d+ з \d+\)/);
    expect(t).not.toMatch(/Період|Тиждень/);
  });

  describe("висновок про сумісність — мітка в першому рядку", () => {
    it("сумісний вибір знайдено (зелена) і немає рішення (жовта)", () => {
      const ok = renderToStaticMarkup(<ResultSummaryBar analysis={compatible} />);
      expect(ok).toContain("Сумісний вибір знайдено");
      expect(ok).toMatch(/bg-ok-bg[^"]*"[^>]*>(<svg.*?<\/svg>)?Сумісний вибір знайдено/);
      const no = renderToStaticMarkup(<ResultSummaryBar analysis={noSolution} />);
      expect(no).toContain("Сумісного рішення немає");
      expect(no).toMatch(/bg-warn-bg[^"]*"[^>]*>(<svg.*?<\/svg>)?Сумісного рішення немає/);
    });

    it("часткові дані без рішення: не «Сумісного рішення немає», а «Немає рішення в перевіреній частині»", () => {
      const t = text(partialNoSolution);
      expect(t).toContain("Немає рішення в перевіреній частині");
      expect(t).not.toContain("Сумісного рішення немає");
    });

    it("два рядки: заголовок, висновок і покриття — потім «Накладки:» з мітками перетинів", () => {
      const t = text(noSolution);
      const at = (x: string) => t.indexOf(x);
      expect(at("Сумісного рішення немає")).toBeGreaterThan(at("Оцінка сумісності груп"));
      expect(at("покриття")).toBeGreaterThan(at("Сумісного рішення немає"));
      expect(at("Накладки:")).toBeGreaterThan(at("покриття"));
      expect(at("Накладки:")).toBeLessThan(Math.max(at("Неминучі:"), at("Не встановлено:"), at("Можна уникнути:"), at("Перетинів немає")));
    });
  });

  it("часткові дані: «Часткове покриття», повні: «Повне покриття»", () => {
    expect(text(partial)).toContain("Часткове покриття");
    expect(text(compatible)).toContain("Повне покриття");
  });

  describe("перетини: окремі блоки за неминучістю", () => {
    const base = noSolution.details!.calendarOverlaps[0];
    const o = (
      kind: "CROSS_DISCIPLINE" | "INTERNAL_GROUP" | "ALTERNATIVE_GROUPS" | "FIXED_LECTURES",
      isInevitable: boolean | null,
    ) => ({
      ...base,
      kind,
      isInevitable,
      proofScope: isInevitable === null ? null : ("FULL_PLAN" as const),
    });
    const withOverlaps = (overlaps: ReturnType<typeof o>[], overviewComplete = true): AnalysisDTO => ({
      ...noSolution,
      details: { ...noSolution.details!, calendarOverlaps: overlaps, overlapOverviewComplete: overviewComplete },
    });

    it("неминучі, ті що можна уникнути, і не встановлені — окремі мітки з лічильниками", () => {
      const t = text(
        withOverlaps([o("CROSS_DISCIPLINE", true), o("CROSS_DISCIPLINE", false), o("CROSS_DISCIPLINE", false), o("CROSS_DISCIPLINE", null)]),
      );
      expect(t).toContain("Неминучі: 1");
      expect(t).toContain("Можна уникнути: 2");
      expect(t).toContain("Не встановлено: 1");
      expect(t).not.toMatch(/у календарі/);
    });

    it("часткове покриття: `true` + VERIFIED_SUBSET без блоку — «Неминучі в перевіреній частині», без «щонайменше» (#210)", () => {
      const partialNoBlock: AnalysisDTO = { ...withOverlaps([o("CROSS_DISCIPLINE", true), o("CROSS_DISCIPLINE", null)]), coverage: "PARTIAL" };
      const t = text(partialNoBlock);
      expect(t).toContain("Неминучі в перевіреній частині: 1");
      expect(t).not.toContain("щонайменше");
      expect(t).toContain("Не встановлено: 1");
    });

    it("мітка з нульовим лічильником не показується", () => {
      const t = text(withOverlaps([o("CROSS_DISCIPLINE", false)]));
      expect(t).toContain("Можна уникнути: 1");
      expect(t).not.toContain("Неминучі");
      expect(t).not.toContain("Не встановлено");
    });

    it("альтернативні групи однієї дисципліни не рахуються; без перетинів — «Перетинів немає»", () => {
      const t = text(withOverlaps([o("ALTERNATIVE_GROUPS", null)]));
      expect(t).toContain("Перетинів немає");
      expect(t).not.toMatch(/Неминучі|Можна уникнути|Не встановлено/);
    });

    it("перетин лекцій дисципліни без груп (FIXED_LECTURES) рахується за isInevitable, як перетин різних дисциплін", () => {
      const t = text(withOverlaps([o("FIXED_LECTURES", true), o("FIXED_LECTURES", null)]));
      expect(t).toContain("Неминучі: 1");
      expect(t).toContain("Не встановлено: 1");
      expect(t).not.toContain("Перетинів немає");
    });

    it("накладка всередині групи — окрема мітка", () => {
      expect(text(withOverlaps([o("INTERNAL_GROUP", null)]))).toContain("Накладка в групі: 1");
    });

    it("неповний огляд: застереження поруч із лічильниками знайдених перетинів, без «Перетинів немає»", () => {
      const t = text(withOverlaps([o("CROSS_DISCIPLINE", true)], false));
      expect(t).toContain("Огляд перетинів неповний");
      expect(t).toContain("Неминучі: 1");
      expect(text(withOverlaps([], false))).not.toContain("Перетинів немає");
    });
  });

  it("слот дій (кнопка звіту) виводиться в шапці", () => {
    const html = renderToStaticMarkup(<ResultSummaryBar analysis={noSolution} actions={<button>ЗВІТ</button>} />);
    expect(html).toContain("ЗВІТ");
    expect(html.indexOf("ЗВІТ")).toBeGreaterThan(html.indexOf("Оцінка сумісності груп"));
  });

  it("без результату (details = null) нічого не показує", () => {
    expect(text(running).trim()).toBe("");
  });
});
