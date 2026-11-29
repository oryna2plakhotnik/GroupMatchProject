import { describe, expect, it } from "vitest";
import { AVAILABILITY, readyLabels } from "./serviceScope";

// Рев'ю PR #184 (п. 5): сторінка результату з категоріями, замінами й перетинами злита в main (PR #178);
// календар «Усі заняття» (PR #181) і HTML-звіт — ні.
describe("AVAILABILITY за станом main", () => {
  it("категорії, заміни й перетини доступні, календар і звіт — ні", () => {
    const by = Object.fromEntries(AVAILABILITY.map((a) => [a.key, a.ready]));
    expect(by.result).toBe(true);
    expect(by.calendar).toBe(false);
    expect(by.report).toBe(false);
  });

  it("«найближчим часом» не містить уже працюючого", () => {
    expect(readyLabels(false).join(" ")).not.toMatch(/категор|заміни/);
    expect(readyLabels(true).join(" ")).toMatch(/категор/);
  });
});
