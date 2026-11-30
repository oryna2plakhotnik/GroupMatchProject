import { describe, expect, it } from "vitest";
import { compatible } from "../dev/fixtures/analysis";
import { PLACEABLE_UNUSABLE_TEXT } from "../lib/analysisLabels";
import { REPORT_NOTES, SERVICE_DOES_NOT, SERVICE_LIMITS } from "../lib/serviceScope";
import { buildReportHtml } from "./buildReportHtml";

// Додано за рев'ю PR #189 (наявні тести не змінюються).
const at = new Date(2026, 10, 30, 12, 0);

describe("рев'ю PR #189", () => {
  it("некоректний calculatedAt не друкується як Invalid Date", () => {
    const html = buildReportHtml({ ...compatible, calculatedAt: "не-дата" }, { generatedAt: at });
    expect(html).not.toContain("Invalid Date");
    expect(html).not.toContain("Аналіз завершено");
  });

  it("тиждень поза межами обмежується періодом, а не дає порожній заголовок", () => {
    expect(buildReportHtml(compatible, { week: 99, generatedAt: at })).toContain("Тиждень 14 з 14");
    expect(buildReportHtml(compatible, { week: 0, generatedAt: at })).toContain("Тиждень 1 з 14");
  });

  it("заголовок сторінки має семестр і не потрапляє у розмітку сирим", () => {
    expect(buildReportHtml(compatible, { generatedAt: at })).toMatch(/<title>Звіт GroupMatch — Осінній семестр<\/title>/);
  });

  it("недійсний generatedAt не друкується як Invalid Date", () => {
    const html = buildReportHtml(compatible, { generatedAt: new Date("не-дата") });
    expect(html).not.toContain("Invalid Date");
    expect(html).not.toContain("Сформовано");
  });

  it("PLACEABLE-заняття без придатних тижнів потрапляє в «Не вдалося розмістити» з причиною", () => {
    const lessons = compatible.details!.catalog.lessons.map((l) => (l.id === "l-А1" ? { ...l, weeks: [99] } : l));
    const a = { ...compatible, details: { ...compatible.details!, catalog: { ...compatible.details!.catalog, lessons } } };
    const html = buildReportHtml(a, { generatedAt: at });
    expect(html).toContain(PLACEABLE_UNUSABLE_TEXT(14));
    expect(buildReportHtml(compatible, { generatedAt: at })).not.toContain(PLACEABLE_UNUSABLE_TEXT(14));
  });

  it("межі сервісу беруться з serviceScope.ts", () => {
    const html = buildReportHtml(compatible, { generatedAt: at });
    for (const note of [...REPORT_NOTES, ...SERVICE_DOES_NOT, ...SERVICE_LIMITS]) {
      expect(html).toContain(note.replace(/’/g, "’"));
    }
  });
});
