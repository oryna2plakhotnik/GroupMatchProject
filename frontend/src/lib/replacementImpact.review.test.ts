import { describe, expect, it } from "vitest";
import { ApiError, type FileDTO, type ReplacementImpactDTO } from "../api";
import { canReplace, effectsNote, impactLines, isRevisionMismatch } from "./replacementImpact";

const impact = (over: Partial<ReplacementImpactDTO> = {}): ReplacementImpactDTO => ({
  fileId: "f1",
  generation: 1,
  affectedEditCount: 0,
  affectedManualEntityIds: ["a"],
  affectedMappingDisciplineIds: [],
  affectedDuplicateDecisionCount: 0,
  ...over,
});

describe("isRevisionMismatch (412: наслідки застаріли)", () => {
  it("412 INPUT_REVISION_MISMATCH", () => {
    expect(isRevisionMismatch(new ApiError("x", 412, "INPUT_REVISION_MISMATCH"))).toBe(true);
    expect(isRevisionMismatch(new ApiError("x", 409, "FILE_GENERATION_CONFLICT"))).toBe(false);
    expect(isRevisionMismatch(new Error("x"))).toBe(false);
  });
});

describe("canReplace: лише файли з остаточним станом", () => {
  const status = (s: string) => ({ status: s }) as FileDTO;
  it.each(["FAILED", "PROCESSED", "PROCESSED_WITH_WARNINGS"])("%s — можна", (s) => expect(canReplace(status(s))).toBe(true));
  it.each(["PROCESSING", "UPLOADED", ""])("%j — не можна", (s) => expect(canReplace(status(s))).toBe(false));
  it("без файлу — не можна", () => expect(canReplace(undefined)).toBe(false));
});

describe("тексти наслідків відповідають backend (domain/replacement.py)", () => {
  it.each(["INP", "SCHEDULE"] as const)("%s: згадано підтвердження груп зачеплених дисциплін і очищення результату", (type) => {
    const text = effectsNote(type);
    expect(text).toContain("груп");
    expect(text).toContain("результат");
  });

  it("ручні сутності названо нейтрально: пов'язані з файлом (для ІНП — з його дисциплінами)", () => {
    const line = impactLines(impact())[0];
    expect(line).toContain("вручну");
    expect(line).not.toContain("до цього файлу");
  });
});
