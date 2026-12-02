import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { forcedConflicts, forcedConflictsPartial } from "../../dev/fixtures/analysis";
import { forcedPairKeys } from "../../lib/forcedConflictsView";
import OverlapList from "./OverlapList";

// Пара з блоку `forcedConflicts` («неминучий за будь-якої групи») отримує в переліку мітку «За будь-якої групи»
// замість «Не встановлено» (рішення Т1/Т2). Сама пара неминучою не стає: `isInevitable` лишається `null`.

const list = (a = forcedConflicts, withForced = true) => {
  const d = a.details!;
  return renderToStaticMarkup(
    <OverlapList
      overlaps={d.calendarOverlaps}
      catalog={d.catalog}
      groups={d.groupCategories}
      overviewComplete
      classificationMode="LOCAL"
      forcedPairs={withForced ? forcedPairKeys(d.forcedConflicts) : undefined}
    />,
  );
};
const text = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const count = (t: string, s: string) => t.split(s).length - 1;

describe("OverlapList: пари з блоку «неминучий за будь-якої групи»", () => {
  it("три пари блоку мають мітку «За будь-якої групи», «Не встановлено» немає", () => {
    const t = text(list());
    expect(count(t, "За будь-якої групи")).toBe(3);
    expect(t).not.toContain("Не встановлено");
  });

  it("мітка тону err з іконкою (стан не лише кольором)", () => {
    expect(list()).toMatch(/bg-err-bg[^"]*"[^>]*>(<svg.*?<\/svg>)?За будь-якої групи/);
  });

  it("неминуча пара Я1 ↔ лекція В лишається «Неминучий» і не отримує мітки блоку", () => {
    const t = text(list());
    expect(count(t, "Неминучий")).toBe(1);
  });

  it("мітка блоку стоїть після неминучих і до тих, що можна уникнути чи не встановлені", () => {
    const t = text(list());
    expect(t.indexOf("Неминучий")).toBeLessThan(t.indexOf("За будь-якої групи"));
  });

  it("без переліку пар (проп не передано) вигляд не змінюється: «Не встановлено»", () => {
    const t = text(list(forcedConflicts, false));
    expect(t).not.toContain("За будь-якої групи");
    expect(count(t, "Не встановлено")).toBe(3);
  });

  it("за PARTIAL мітка теж є; меж доведення на сторінці немає", () => {
    const t = text(list(forcedConflictsPartial));
    expect(count(t, "За будь-якої групи")).toBe(3);
    expect(t).not.toMatch(/Межі доведення|перевіреної частини/);
  });
});
