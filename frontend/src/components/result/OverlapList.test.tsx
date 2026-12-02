import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { noSolution } from "../../dev/fixtures/analysis";
import OverlapList from "./OverlapList";

const d = noSolution.details!;
const html = (overlaps = d.calendarOverlaps, overviewComplete = true) =>
  renderToStaticMarkup(<OverlapList overlaps={overlaps} catalog={d.catalog} overviewComplete={overviewComplete} />);
const text = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("OverlapList: скорочений вигляд", () => {
  it("розрізняє неминучий перетин, той що можна уникнути, і не встановлений", () => {
    const t = text(html());
    expect(t).toContain("Неминучий");
    expect(t).toContain("Можна уникнути");
    expect(t).toContain("Не встановлено");
  });

  it("без пояснень з DTO й довгих підписів", () => {
    const t = text(html());
    for (const o of d.calendarOverlaps) expect(t).not.toContain(o.explanation);
    expect(t).not.toContain("Перетин при поєднанні цих груп");
    expect(t).not.toContain("Усі показані групи");
  });

  it("неминучі стоять перед тими, що можна уникнути", () => {
    const t = text(html());
    expect(t.indexOf("Неминучий")).toBeLessThan(t.indexOf("Можна уникнути"));
  });

  it("альтернативні групи однієї дисципліни — окрема мітка, не «Неминучий»", () => {
    const alt = { ...d.calendarOverlaps[0], kind: "ALTERNATIVE_GROUPS" as const, isInevitable: true };
    const t = text(html([alt]));
    expect(t).toContain("Альтернативи");
    expect(t).not.toContain("Неминучий");
  });

  it("неповний огляд лишає застереження", () => {
    expect(text(html(d.calendarOverlaps, false))).toContain("відсутність перетину не доведена");
    expect(text(html([]))).toContain("Перетинів не знайдено");
  });
});
