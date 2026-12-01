import { describe, expect, it } from "vitest";
import { ApiError, type ReplacementImpactDTO } from "../api";
import { effectsNote, hasLoss, impactLines, isGenerationConflict, isReplacementConfirmationRequired } from "./replacementImpact";

const impact = (over: Partial<ReplacementImpactDTO> = {}): ReplacementImpactDTO => ({
  fileId: "f1",
  generation: 2,
  affectedEditCount: 0,
  affectedManualEntityIds: [],
  affectedMappingDisciplineIds: [],
  affectedDuplicateDecisionCount: 0,
  ...over,
});

describe("розпізнавання помилок заміни", () => {
  it("409 REPLACEMENT_CONFIRMATION_REQUIRED", () => {
    expect(isReplacementConfirmationRequired(new ApiError("x", 409, "REPLACEMENT_CONFIRMATION_REQUIRED"))).toBe(true);
  });
  it("інший 409 і не-ApiError — ні", () => {
    expect(isReplacementConfirmationRequired(new ApiError("x", 409, "FILE_GENERATION_CONFLICT"))).toBe(false);
    expect(isReplacementConfirmationRequired(new Error("x"))).toBe(false);
    expect(isReplacementConfirmationRequired(null)).toBe(false);
  });
  it("409 FILE_GENERATION_CONFLICT", () => {
    expect(isGenerationConflict(new ApiError("x", 409, "FILE_GENERATION_CONFLICT"))).toBe(true);
    expect(isGenerationConflict(new ApiError("x", 409, "REPLACEMENT_CONFIRMATION_REQUIRED"))).toBe(false);
  });
});

describe("impactLines", () => {
  it("порожні втрати — жодного рядка", () => {
    expect(impactLines(impact())).toEqual([]);
    expect(hasLoss(impact())).toBe(false);
  });

  it("показує лише ненульові категорії з кількостями", () => {
    const lines = impactLines(
      impact({ affectedEditCount: 3, affectedManualEntityIds: ["a", "b"], affectedMappingDisciplineIds: ["d"], affectedDuplicateDecisionCount: 1 }),
    );
    expect(lines).toHaveLength(4);
    expect(lines.join("\n")).toContain("3");
    expect(lines.join("\n")).toContain("2");
    expect(hasLoss(impact({ affectedEditCount: 1 }))).toBe(true);
  });

  it("лише ручні сутності — один рядок", () => {
    expect(impactLines(impact({ affectedManualEntityIds: ["a"] }))).toHaveLength(1);
  });
});

describe("effectsNote", () => {
  it("для ІНП згадує скидання підтвердження переліку й очищення результату", () => {
    const text = effectsNote("INP");
    expect(text).toContain("переліку");
    expect(text).toContain("результат");
  });
  it("для розкладу — лише очищення результату", () => {
    const text = effectsNote("SCHEDULE");
    expect(text).toContain("результат");
    expect(text).not.toContain("переліку");
  });
});
