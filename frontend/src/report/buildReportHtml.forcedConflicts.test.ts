import { describe, expect, it } from "vitest";
import type { AnalysisDTO } from "../api";
import { compatible, EVIL, forcedConflicts, forcedConflictsPartial, noSolution, partial } from "../dev/fixtures/analysis";
import { buildReportHtml } from "./buildReportHtml";

// Розділ «Неминучий за будь-якої групи» у звіті: повний виклад (НП-11, ADR-0011) — пояснення, межі доведення,
// пари з днем, часом і тижнями.

const GENERATED_AT = new Date(2026, 10, 30, 12, 0);
const build = (a: AnalysisDTO) => buildReportHtml(a, { generatedAt: GENERATED_AT });
const HEADING = "<h2>Неминучий за будь-якої групи</h2>";
/** Текст розділу: від заголовка до наступного <h2>. */
const section = (html: string) => {
  const from = html.indexOf(HEADING);
  if (from < 0) return "";
  const rest = html.slice(from + HEADING.length);
  const next = rest.indexOf("<h2>");
  return next < 0 ? rest : rest.slice(0, next);
};
const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("звіт: розділ «Неминучий за будь-якої групи»", () => {
  it("без блоку розділу немає", () => {
    for (const a of [compatible, noSolution, partial]) expect(build(a)).not.toContain(HEADING);
  });

  it("розділ іде після «Перетини занять» і перед календарем", () => {
    const html = build(forcedConflicts);
    expect(html.indexOf(HEADING)).toBeGreaterThan(html.indexOf("<h2>Перетини занять</h2>"));
    expect(html.indexOf(HEADING)).toBeLessThan(html.indexOf("Календар «Усі заняття»"));
  });

  it("для дисципліни: назва, пояснення backend і межі доведення", () => {
    const t = plain(section(build(forcedConflicts)));
    expect(t).toContain("Дисципліна Р");
    expect(t).toContain("можна лише обрати, з ким перетинатися");
    expect(t).toContain("Межі доведення: весь ІНП");
  });

  it("для кожної групи — пари занять з днем, часом і спільними тижнями з calendarOverlaps", () => {
    const t = plain(section(build(forcedConflicts)));
    expect(t).toContain("Р1");
    expect(t).toContain("Р2");
    expect(t).toContain("Дисципліна Р (Р1) ↔ Дисципліна В (В1)");
    expect(t).toContain("Понеділок, 15:00–16:20");
    expect(t).toContain("Понеділок, 13:30–14:50");
    expect(t).toMatch(/тижні: 1–14/);
  });

  it("окремі пари лишаються без визначеної неминучості — це сказано", () => {
    const t = plain(section(build(forcedConflicts)));
    expect(t).toContain("Неминучість не встановлено");
    expect(t).toContain("заміна створює інший перетин");
  });

  it("вступ розділу сам називає межу: FULL — без застережень, PARTIAL — лише перевірена частина", () => {
    const intro = (a: AnalysisDTO) => plain(section(build(a))).split("Дисципліна Р")[0];
    expect(intro(forcedConflicts)).not.toContain("перевіреної частини");
    expect(intro(forcedConflictsPartial)).toContain("Лише для перевіреної частини");
  });

  it("вступ пояснює склад «Неминучі: щонайменше N» зі сторінки: пари `true` + по одній накладці на дисципліну розділу", () => {
    const t = plain(section(build(forcedConflicts)));
    expect(t).toContain("щонайменше N");
    expect(t).toContain("по одній накладці на кожну дисципліну цього розділу");
    expect(t).toContain("не мають спільних пар");
  });

  it("за PARTIAL: межі доведення — лише перевірена частина", () => {
    const t = plain(section(build(forcedConflictsPartial)));
    expect(t).toContain("Межі доведення: лише перевірена частина");
    expect(t).toContain("Лише для перевіреної частини");
  });

  it("пара без запису в calendarOverlaps не отримує вигаданих дня й часу", () => {
    const d = forcedConflicts.details;
    if (!d) throw new Error("фікстура без details");
    const a: AnalysisDTO = { ...forcedConflicts, id: "mock-forced-no-geometry", details: { ...d, calendarOverlaps: [] } };
    const t = plain(section(build(a)));
    expect(t).toContain("Дисципліна Р (Р1) ↔ Дисципліна В (В1)");
    expect(t).not.toMatch(/\d{2}:\d{2}/);
  });

  it("небезпечний текст пояснення виводиться лише як текст", () => {
    const d = forcedConflicts.details;
    if (!d) throw new Error("фікстура без details");
    const a: AnalysisDTO = {
      ...forcedConflicts,
      details: { ...d, forcedConflicts: d.forcedConflicts.map((f) => ({ ...f, explanation: EVIL })) },
    };
    const html = build(a);
    expect(html).not.toContain(EVIL);
    expect(html).toContain("&lt;script&gt;");
  });
});
