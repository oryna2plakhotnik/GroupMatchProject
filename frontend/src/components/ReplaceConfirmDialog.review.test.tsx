import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReplacementImpactDTO } from "../api";
import ReplaceConfirmDialog from "./ReplaceConfirmDialog";

// Рев'ю PR #195: точні рядки втрат (а не toContain("3")) і «Скасувати» не мовчки ігнорується під час запиту.
const impact: ReplacementImpactDTO = {
  fileId: "f1",
  generation: 2,
  affectedEditCount: 3,
  affectedManualEntityIds: ["a", "b"],
  affectedMappingDisciplineIds: ["d"],
  affectedDuplicateDecisionCount: 0,
};
const render = (busy: boolean) =>
  renderToStaticMarkup(
    <ReplaceConfirmDialog impact={impact} sourceType="SCHEDULE" busy={busy} onConfirm={() => {}} onCancel={() => {}} />,
  );

describe("ReplaceConfirmDialog: точний перелік", () => {
  it("кожна категорія — окремий пункт зі своєю кількістю; нульова не показується", () => {
    const html = render(false);
    expect(html).toContain("<li>Правки й видалення записів: 3.</li>");
    expect(html).toContain("<li>Групи й заняття, додані вручну й пов&#x27;язані з цим файлом: 2.</li>");
    expect(html).toContain("<li>Підтверджені зіставлення дисциплін: 1.</li>");
    expect(html).not.toContain("Рішення щодо дублів");
  });
});

describe("ReplaceConfirmDialog: busy", () => {
  it("обидві кнопки aria-disabled під час запиту (скасування не діє мовчки)", () => {
    expect(render(true).match(/aria-disabled="true"/g)?.length).toBe(2);
  });
  it("без busy жодна не aria-disabled", () => {
    expect(render(false)).not.toContain('aria-disabled="true"');
  });
});
