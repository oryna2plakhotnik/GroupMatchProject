import { describe, expect, it, vi } from "vitest";
import { ApiError, type ReplacementImpactDTO } from "../api";
import { attemptReplace } from "./replaceFlow";

// Рев'ю PR #195: якщо GET replacement-impact падає після 409, студент має знати, що заміну НЕ виконано.
describe("attemptReplace: збій запиту наслідків", () => {
  it("кидає помилку із поясненням, що заміну не виконано, і з кодом/статусом першопричини", async () => {
    const confirm = new ApiError("x", 409, "REPLACEMENT_CONFIRMATION_REQUIRED");
    const replace = vi.fn().mockRejectedValue(confirm);
    const impact = vi.fn().mockRejectedValue(new ApiError("Сервер недоступний.", undefined, "NETWORK_ERROR"));
    let thrown: unknown;
    try {
      await attemptReplace({ replace, impact: impact as () => Promise<{ data: ReplacementImpactDTO; meta: never }> }, false);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ApiError);
    expect((thrown as ApiError).message).toContain("Заміну не виконано");
    expect((thrown as ApiError).message).toContain("Сервер недоступний.");
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
