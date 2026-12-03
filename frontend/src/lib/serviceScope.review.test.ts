import { describe, expect, it } from "vitest";
import { AVAILABILITY, readyLabels } from "./serviceScope";

// Стан `main` (AGENTS.md §4): сторінка результату з категоріями, замінами й перетинами, календар «Усі заняття»
// і HTML-звіт уже працюють. Раніше цей тест фіксував стан до злиття календаря й звіту (PR #181).
describe("AVAILABILITY за станом main", () => {
  it("категорії, заміни, перетини, календар і звіт доступні", () => {
    const by = Object.fromEntries(AVAILABILITY.map((a) => [a.key, a.ready]));
    expect(by.result).toBe(true);
    expect(by.calendar).toBe(true);
    expect(by.report).toBe(true);
  });

  it("«найближчим часом» не містить уже працюючого", () => {
    expect(readyLabels(false).join(" ")).not.toMatch(/категор|заміни/);
    expect(readyLabels(true).join(" ")).toMatch(/категор/);
  });

  it("ручне додавання, редагування й видалення груп і занять (UI 8.3) подані як працюючі", () => {
    const by = Object.fromEntries(AVAILABILITY.map((a) => [a.key, a.ready]));
    expect(by.manual).toBe(true);
    expect(by.manualEdit).toBe(true);
    const manualEdit = AVAILABILITY.find((a) => a.key === "manualEdit");
    expect(readyLabels(true)).toContain(manualEdit?.label);
    expect(readyLabels(false)).not.toContain(manualEdit?.label);
  });

  it("виправлення типу й семестру дисципліни (DisciplineEditForm) подано як працююче", () => {
    const item = AVAILABILITY.find((a) => a.key === "disciplineEdit");
    expect(item?.ready).toBe(true);
    expect(readyLabels(true)).toContain(item?.label);
    expect(item?.label).toMatch(/тип/);
    expect(item?.label).toMatch(/семестр/);
  });
});
