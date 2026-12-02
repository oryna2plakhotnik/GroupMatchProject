import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { forcedConflicts, forcedConflictsPartial } from "../../dev/fixtures/analysis";
import { forcedPairKeys } from "../../lib/forcedConflictsView";
import OverlapList from "./OverlapList";

// Пара з блоку `forcedConflicts` («неминучий за будь-якої групи») отримує в переліку мітку «Неминучий за будь-якої
// групи» замість «Не встановлено» (рішення Т1/Т2). Неминучість стосується дисципліни: сама пара не стає `true`
// (`isInevitable` лишається `null`), тож мітка інша, ніж «Неминучий» для `true`.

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
const LABEL = "Неминучий за будь-якої групи";

describe("OverlapList: пари з блоку «неминучий за будь-якої групи»", () => {
  it("три пари блоку мають мітку «Неминучий за будь-якої групи», «Не встановлено» немає", () => {
    const t = text(list());
    expect(count(t, LABEL)).toBe(3);
    expect(t).not.toContain("Не встановлено");
  });

  it("мітка тону err з іконкою (стан не лише кольором)", () => {
    expect(list()).toMatch(/bg-err-bg[^"]*"[^>]*>(<svg.*?<\/svg>)?Неминучий за будь-якої групи/);
  });

  it("неминуча пара Я1 ↔ лекція В лишається просто «Неминучий» і не отримує мітки блоку", () => {
    const html = list();
    expect(count(html, "Неминучий</span>")).toBe(1);
    expect(count(html, `${LABEL}</span>`)).toBe(3);
  });

  it("мітка блоку стоїть після неминучої пари `true`", () => {
    const html = list();
    expect(html.indexOf("Неминучий</span>")).toBeGreaterThan(-1);
    expect(html.indexOf("Неминучий</span>")).toBeLessThan(html.indexOf(`${LABEL}</span>`));
  });

  it("без переліку пар (проп не передано) вигляд не змінюється: «Не встановлено»", () => {
    const t = text(list(forcedConflicts, false));
    expect(t).not.toContain("За будь-якої групи");
    expect(count(t, "Не встановлено")).toBe(3);
  });

  it("за PARTIAL мітка теж є; меж доведення на сторінці немає", () => {
    const t = text(list(forcedConflictsPartial));
    expect(count(t, LABEL)).toBe(3);
    expect(t).not.toMatch(/Межі доведення|перевіреної частини/);
  });
});
