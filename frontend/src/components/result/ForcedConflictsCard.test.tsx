import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { forcedConflicts, forcedConflictsPartial } from "../../dev/fixtures/analysis";
import type { AnalysisDetails } from "../../api";
import ForcedConflictsCard from "./ForcedConflictsCard";

// Скорочений блок на /result (ADR-0011 п. 3): дисципліна, мітка, групи й «перетин із: …». Без пояснень, меж
// доведення, тижнів і днів — вони в HTML-звіті.

const details = (a: { details: AnalysisDetails | null }): AnalysisDetails => {
  if (!a.details) throw new Error("фікстура без details");
  return a.details;
};
const render = (a = forcedConflicts, props: { highlightedDisciplineId?: string | null } = {}) => {
  const d = details(a);
  return renderToStaticMarkup(<ForcedConflictsCard forcedConflicts={d.forcedConflicts} catalog={d.catalog} {...props} />);
};
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ForcedConflictsCard", () => {
  it("порожній перелік — нічого не рендериться", () => {
    const d = details(forcedConflicts);
    expect(renderToStaticMarkup(<ForcedConflictsCard forcedConflicts={[]} catalog={d.catalog} />)).toBe("");
  });

  it("заголовок блоку, назва дисципліни й мітка", () => {
    const t = text(render());
    expect(t).toContain("Неминучий за будь-якої групи");
    expect(t).toContain("Дисципліна Р");
    expect(t.match(/Неминучий за будь-якої групи/g)?.length).toBeGreaterThanOrEqual(2); // заголовок і мітка
  });

  it("кожна група дисципліни з рядками «перетин із: …»", () => {
    const t = text(render());
    expect(t).toContain("Р1");
    expect(t).toContain("Р2");
    expect(t).toContain("перетин із: Дисципліна В (В1)");
    expect(t).toContain("перетин із: Дисципліна Я (Я1)");
    expect(t).toContain("перетин із: Дисципліна В (лекція)");
  });

  it("на сторінці немає пояснення, меж доведення, днів, часу й тижнів (це лише звіт)", () => {
    for (const a of [forcedConflicts, forcedConflictsPartial]) {
      const t = text(render(a));
      expect(t).not.toContain("Умовне пояснення");
      expect(t).not.toMatch(/перевіреної частини|перевірена частина|Межі доведення/);
      expect(t).not.toMatch(/тижн|\d{2}:\d{2}/i);
    }
  });

  it("клікабельна ціль підсвічення з клавіатури: role=button, tabindex, aria-pressed", () => {
    const html = render();
    expect(html).toMatch(/role="button"/);
    expect(html).toMatch(/tabindex="0"/);
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("data-focus-target");
  });

  it("підсвічена дисципліна отримує рамку й aria-pressed=true", () => {
    const html = render(forcedConflicts, { highlightedDisciplineId: "d-Р" });
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("ring-2");
    expect(render(forcedConflicts, { highlightedDisciplineId: "d-Я" })).not.toContain("ring-2");
  });
});
