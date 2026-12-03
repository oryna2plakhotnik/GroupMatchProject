import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { noSolution } from "../../dev/fixtures/analysis";
import { discipline, group, lesson, overlap } from "../../dev/fixtures/analysis/builders";
import OverlapList from "./OverlapList";

const d = noSolution.details!;
const html = (overlaps = d.calendarOverlaps, overviewComplete = true) =>
  renderToStaticMarkup(
    <OverlapList overlaps={overlaps} catalog={d.catalog} groups={d.groupCategories} overviewComplete={overviewComplete} />,
  );
const text = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("OverlapList: скорочений вигляд", () => {
  it("розрізняє неминучий перетин, той що можна уникнути, і не встановлений", () => {
    const t = text(html());
    expect(t).toContain("Неминучий");
    expect(t).toContain("Можна уникнути");
    expect(t).toContain("Не встановлено");
  });

  it("без пояснень з DTO й довгих підписів", () => {
    const t = text(html());
    for (const o of d.calendarOverlaps) expect(t).not.toContain(o.explanation);
    expect(t).not.toContain("Перетин при поєднанні цих груп");
    expect(t).not.toContain("Усі показані групи");
  });

  it("неминучі стоять перед тими, що можна уникнути", () => {
    const t = text(html());
    expect(t.indexOf("Неминучий")).toBeLessThan(t.indexOf("Можна уникнути"));
  });

  it("альтернативні групи однієї дисципліни — окрема мітка, не «Неминучий»", () => {
    const alt = { ...d.calendarOverlaps[0], kind: "ALTERNATIVE_GROUPS" as const, isInevitable: true };
    const t = text(html([alt]));
    expect(t).toContain("Альтернативи");
    expect(t).not.toContain("Неминучий");
  });

  it("перетин лекцій дисципліни без груп (FIXED_LECTURES) — мітка за isInevitable, не «Альтернативи» (issue #205)", () => {
    const fixed = { ...d.calendarOverlaps[0], kind: "FIXED_LECTURES" as const };
    const inevitable = text(html([{ ...fixed, isInevitable: true, proofScope: "FULL_PLAN" as const }]));
    expect(inevitable).toContain("Неминучий");
    expect(inevitable).not.toContain("Альтернативи");
    const unknown = text(html([{ ...fixed, isInevitable: null, proofScope: null }]));
    expect(unknown).toContain("Не встановлено");
    expect(unknown).not.toContain("Альтернативи");
  });

  it("неповний огляд лишає застереження", () => {
    expect(text(html(d.calendarOverlaps, false))).toContain("відсутність перетину не доведена");
    expect(text(html([]))).toContain("Перетинів не знайдено");
  });

  describe("підказка, що змінити, щоб уникнути перетину", () => {
    const disciplines = [discipline("dA", "Дисципліна А"), discipline("dB", "Дисципліна Б")];
    const lessons = [
      lesson({ id: "a1", disciplineId: "dA", groupIds: ["gA1"] }),
      lesson({ id: "a2", disciplineId: "dA", groupIds: ["gA2"] }),
      lesson({ id: "a3", disciplineId: "dA", groupIds: ["gA3"] }),
      lesson({ id: "b1", disciplineId: "dB", groupIds: ["gB1"] }),
    ];
    const groups = [group("gA1", "dA", "1", ["a1"]), group("gA2", "dA", "2", ["a2"]), group("gA3", "dA", "3", ["a3"]), group("gB1", "dB", "1", ["b1"])];
    const catalog = { disciplines, groups, lessons, unresolvedRecords: [], issues: [] };
    const analyses = groups.map((g) => ({
      groupId: g.id,
      disciplineId: g.disciplineId,
      compatibility: "FEASIBLE" as const,
      replacementType: null,
      singleReplacement: null,
      packageIds: [],
    }));
    const render = (isInevitable: boolean | null) =>
      text(
        renderToStaticMarkup(
          <OverlapList
            overlaps={[overlap(["a1", "b1"], "CROSS_DISCIPLINE", { isInevitable, proofScope: isInevitable === null ? null : "FULL_PLAN" })]}
            catalog={catalog}
            groups={analyses}
            overviewComplete
          />,
        ),
      );

    it("«Можна уникнути» показує, групу якої дисципліни обрати, і всі підхожі групи", () => {
      expect(render(false)).toContain("оберіть Дисципліна А: Гр. 2, Гр. 3");
    });

    it("підказка «оберіть …» без застереження (рішення Т1 від 03.12: суфікс прибрано)", () => {
      const t = render(false);
      expect(t).toContain("оберіть Дисципліна А: Гр. 2, Гр. 3");
      expect(t).not.toContain("за певних умов");
      expect(t).not.toContain("П-1");
    });

    it("«Неминучий» і «Не встановлено» підказки не мають", () => {
      expect(render(true)).not.toContain("оберіть");
      expect(render(null)).not.toContain("оберіть");
    });
  });
});
