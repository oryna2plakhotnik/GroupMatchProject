import { describe, expect, it } from "vitest";
import type { DisciplineAnalysis } from "../api";
import { resultClassificationMode } from "./analysisView";

// `classificationMode` задається на дисципліну (api.md §8): режим результату не можна брати з першої дисципліни.
const mode = (m: DisciplineAnalysis["classificationMode"]) => ({ classificationMode: m });

describe("resultClassificationMode", () => {
  it("усі GLOBAL — GLOBAL; усі LOCAL — LOCAL", () => {
    expect(resultClassificationMode([mode("GLOBAL"), mode("GLOBAL")])).toBe("GLOBAL");
    expect(resultClassificationMode([mode("LOCAL"), mode("LOCAL")])).toBe("LOCAL");
  });

  it("достатньо однієї LOCAL, незалежно від порядку", () => {
    expect(resultClassificationMode([mode("GLOBAL"), mode("LOCAL")])).toBe("LOCAL");
    expect(resultClassificationMode([mode("LOCAL"), mode("GLOBAL")])).toBe("LOCAL");
  });

  it("NONE (дисципліна без вибору групи) не заважає GLOBAL, навіть якщо вона перша; порожній перелік — NONE", () => {
    expect(resultClassificationMode([mode("NONE"), mode("GLOBAL")])).toBe("GLOBAL");
    expect(resultClassificationMode([mode("NONE")])).toBe("NONE");
    expect(resultClassificationMode([])).toBe("NONE");
  });
});
