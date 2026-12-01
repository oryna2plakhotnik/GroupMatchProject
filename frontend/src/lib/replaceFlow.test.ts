import { describe, expect, it, vi } from "vitest";
import { ApiError, type ReplacementImpactDTO } from "../api";
import { attemptReplace } from "./replaceFlow";

const impact = { fileId: "f1", generation: 4, affectedEditCount: 2, affectedManualEntityIds: [], affectedMappingDisciplineIds: [], affectedDuplicateDecisionCount: 0 } as ReplacementImpactDTO;
const confirmRequired = () => new ApiError("Підтвердіть втрату правок.", 409, "REPLACEMENT_CONFIRMATION_REQUIRED");

describe("attemptReplace: без автоповтору (епік 8 §6.4)", () => {
  it("успіх без залежних правок — REPLACED, наслідки не запитуються", async () => {
    const replace = vi.fn().mockResolvedValue({});
    const getImpact = vi.fn();
    expect(await attemptReplace({ replace, impact: getImpact }, false)).toEqual({ kind: "REPLACED" });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(false);
    expect(getImpact).not.toHaveBeenCalled();
  });

  it("409 REPLACEMENT_CONFIRMATION_REQUIRED — запитує наслідки й повертає CONFIRM; повторного PUT немає", async () => {
    const replace = vi.fn().mockRejectedValue(confirmRequired());
    const getImpact = vi.fn().mockResolvedValue({ data: impact, meta: {} });
    const outcome = await attemptReplace({ replace, impact: getImpact }, false);
    expect(outcome).toEqual({ kind: "CONFIRM", impact });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(getImpact).toHaveBeenCalledTimes(1);
  });

  it("з підтвердженням шле PUT із true один раз", async () => {
    const replace = vi.fn().mockResolvedValue({});
    expect(await attemptReplace({ replace, impact: vi.fn() }, true)).toEqual({ kind: "REPLACED" });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(true);
  });

  it("повторний 409 після підтвердження — помилка, а не новий діалог", async () => {
    const replace = vi.fn().mockRejectedValue(confirmRequired());
    await expect(attemptReplace({ replace, impact: vi.fn() }, true)).rejects.toBeInstanceOf(ApiError);
  });

  it("інші помилки (412, 409 конфлікт покоління) передаються як є, наслідки не запитуються", async () => {
    const conflict = new ApiError("Файл уже змінено.", 409, "FILE_GENERATION_CONFLICT");
    const getImpact = vi.fn();
    await expect(attemptReplace({ replace: vi.fn().mockRejectedValue(conflict), impact: getImpact }, false)).rejects.toBe(conflict);
    expect(getImpact).not.toHaveBeenCalled();
  });
});
