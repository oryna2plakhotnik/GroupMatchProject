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

  it("ручне додавання працює, а редагування й видалення груп і занять (UI 8.3) ще не подані як робочі", () => {
    const by = Object.fromEntries(AVAILABILITY.map((a) => [a.key, a.ready]));
    expect(by.manual).toBe(true);
    expect(by.manualEdit).toBe(false);
    const manualEdit = AVAILABILITY.find((a) => a.key === "manualEdit");
    expect(readyLabels(true)).not.toContain(manualEdit?.label);
    expect(readyLabels(false)).toContain(manualEdit?.label);
  });

  it("виправлення типу й семестру дисципліни (DisciplineEditForm) подано як працююче", () => {
    const item = AVAILABILITY.find((a) => a.key === "disciplineEdit");
    expect(item?.ready).toBe(true);
    expect(readyLabels(true)).toContain(item?.label);
    expect(item?.label).toMatch(/тип/);
    expect(item?.label).toMatch(/семестр/);
  });
});
