import { describe, expect, it } from "vitest";
import { ApiError, type ReplacementImpactDTO } from "../api";
import { confirmationRequest, prepareConfirmation } from "./replaceConfirm";

// Рев'ю PR #195 (п. 1): підтвердження використовує ревізію й покоління, за яких показано наслідки, а не поточні.
const impact = (over: Partial<ReplacementImpactDTO> = {}): ReplacementImpactDTO => ({
  fileId: "f1",
  generation: 4,
  affectedEditCount: 2,
  affectedManualEntityIds: [],
  affectedMappingDisciplineIds: [],
  affectedDuplicateDecisionCount: 0,
  ...over,
});
const chosen = new File(["x"], "a.xlsx");

describe("prepareConfirmation", () => {
  it("запам'ятовує вибраний файл, наслідки й ревізію, з якою їх отримано", () => {
    const pending = prepareConfirmation({ chosen, impact: impact(), fileGeneration: 4, revision: 7 });
    expect(pending).toEqual({ chosen, impact: impact(), revision: 7 });
  });

  it("покоління наслідків ≠ покоління файлу — діалог не відкривається: 409 FILE_GENERATION_CONFLICT", () => {
    let thrown: unknown;
    try {
      prepareConfirmation({ chosen, impact: impact({ generation: 5 }), fileGeneration: 4, revision: 7 });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ApiError);
    expect((thrown as ApiError).status).toBe(409);
    expect((thrown as ApiError).code).toBe("FILE_GENERATION_CONFLICT");
  });

  it("порожні втрати — діалог не відкривається (нема що підтверджувати): помилка з поясненням, без коду контракту", () => {
    let thrown: unknown;
    try {
      prepareConfirmation({
        chosen,
        impact: impact({ affectedEditCount: 0 }),
        fileGeneration: 4,
        revision: 7,
      });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ApiError);
    expect((thrown as ApiError).message).toMatch(/спробуйте/i);
    expect((thrown as ApiError).code).toBeUndefined();
  });
});

describe("confirmationRequest", () => {
  it("бере покоління з наслідків і ревізію з моменту їх отримання, а не поточну", () => {
    const pending = prepareConfirmation({ chosen, impact: impact({ generation: 4 }), fileGeneration: 4, revision: 7 });
    expect(confirmationRequest(pending)).toEqual({ generation: 4, revision: 7 });
  });
});
