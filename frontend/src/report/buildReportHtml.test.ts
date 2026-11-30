import { describe, expect, it } from "vitest";
import type { AnalysisDTO } from "../api";
import { PLACEMENT_REASON_LABELS } from "../lib/analysisLabels";
import { compatible, escaping, EVIL, noSolution, nonOverlappingWeeks, partial } from "../dev/fixtures/analysis";
import { buildReportHtml } from "./buildReportHtml";

// Склад і самодостатність звіту: `api.md` §14, US-25, `docs/epics/06-intro-export.md` §6.5–§6.7, §11.

const GENERATED_AT = new Date(2026, 10, 30, 12, 0);
const build = (a: AnalysisDTO, week?: number) => buildReportHtml(a, { week, generatedAt: GENERATED_AT });
const count = (html: string, needle: string) => html.split(needle).length - 1;

const reports: [string, AnalysisDTO][] = [
  ["compatible", compatible],
  ["noSolution", noSolution],
  ["partial", partial],
  ["nonOverlappingWeeks", nonOverlappingWeeks],
  ["escaping", escaping],
];

describe.each(reports)("%s: самодостатність", (_, a) => {
  const html = build(a);

  it("без скриптів, обробників подій, зовнішніх ресурсів і <link>", () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link/i);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/(src|href)="(https?:)?\/\//i);
    expect(html).not.toMatch(/url\(/i);
  });

  it("має doctype, lang, charset, viewport, вбудовані стилі й заголовок із семестром", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="uk">');
    expect(html).toContain('<meta charset="utf-8"');
    expect(html).toContain('name="viewport"');
    expect(html).toMatch(/<style[^>]*>[\s\S]+<\/style>/);
    expect(html).toMatch(/<title>[^<]*Осінн/i);
  });

  it("не містить внутрішніх і службових даних", () => {
    expect(html).not.toContain("referenceSelection");
    expect(html).not.toMatch(/sessionId|X-Session-ID|localStorage/i);
    expect(html).not.toContain('"schemaVersion"');
    expect(html).not.toContain(a.id);
  });

  it("пояснює, що всі показані групи не потрібно відвідувати одночасно, і що це знімок", () => {
    expect(html).toContain("не потрібно відвідувати одночасно");
    expect(html).toContain("знімок");
  });
});

describe("екранування", () => {
  const html = build(escaping);

  it("небезпечний текст виводиться лише як текст", () => {
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;А&quot; &#x27;Б&#x27;");
    expect(html).not.toContain(EVIL);
  });

  it("назва дисципліни, пояснення й попередження екрановані", () => {
    expect(count(html, "&lt;script&gt;")).toBeGreaterThanOrEqual(4);
  });
});

describe("календар обраного тижня", () => {
  it("за відсутності тижня береться тиждень 1", () => {
    const html = build(nonOverlappingWeeks);
    expect(html).toContain("Тиждень 1 з 14");
    expect(html).toContain('data-calendar-lesson="l-А1"');
    expect(html).not.toContain('data-calendar-lesson="l-Б1"');
  });

  it("явно обраний тиждень показує лише його заняття", () => {
    const html = build(nonOverlappingWeeks, 2);
    expect(html).toContain("Тиждень 2 з 14");
    expect(html).toContain('data-calendar-lesson="l-Б1"');
    expect(html).not.toContain('data-calendar-lesson="l-А1"');
  });
});

describe("повний перелік занять", () => {
  it("містить заняття поза показаним тижнем, із тижнями", () => {
    const html = build(nonOverlappingWeeks, 1);
    expect(html).toContain('id="lesson-l-Б1"');
    expect(html).toContain("2, 4, 6, 8, 10, 12, 14");
  });

  it("спільна лекція зустрічається один раз із усіма групами", () => {
    const html = build(compatible);
    expect(count(html, 'id="lesson-l-Г-лекція"')).toBe(1);
    expect(count(html, 'data-calendar-lesson="l-Г-лекція"')).toBeLessThanOrEqual(1);
    const row = html.split('id="lesson-l-Г-лекція"')[1].split("</tr>")[0];
    expect(row).toContain("Г1");
    expect(row).toContain("Г2");
  });

  it("містить заняття всіх груп каталогу", () => {
    const html = build(compatible);
    for (const l of compatible.details?.catalog.lessons ?? []) expect(html).toContain(`id="lesson-${l.id}"`);
  });
});

describe("неповні дані", () => {
  const html = build(partial);
  const details = partial.details!;

  it("нерозміщені заняття — з причинами, окремо від календаря", () => {
    expect(html).toContain("Не вдалося розмістити в календарі");
    for (const l of details.catalog.lessons) {
      for (const r of l.calendarPlacement.reasons) expect(html).toContain(PLACEMENT_REASON_LABELS[r]);
      if (l.calendarPlacement.status === "UNPLACED") expect(html).not.toContain(`data-calendar-lesson="${l.id}"`);
    }
  });

  it("unresolvedRecords із повідомленнями та місцем у джерелі", () => {
    for (const r of details.catalog.unresolvedRecords) {
      expect(html).toContain(r.message);
      expect(html).toContain(r.location);
    }
  });

  it("невраховані дисципліни й неперевірені групи названо", () => {
    expect(html).toContain("Область перевірки");
    for (const id of details.scope.unaccountedDisciplineIds) {
      expect(html).toContain(details.catalog.disciplines.find((d) => d.id === id)!.name);
    }
    for (const id of details.scope.uncheckedGroupIds) {
      expect(html).toContain(details.catalog.groups.find((g) => g.id === id)!.name);
    }
  });

  it("є позначка «лише для перевіреної частини» та межі висновків", () => {
    expect(html).toContain("лише для перевіреної частини");
    for (const w of details.warnings) expect(html).toContain(w.message);
  });

  it("орієнтири запису виводяться лише з registrationGuide", () => {
    for (const h of details.registrationGuide) expect(html).toContain(h.message);
    expect(build(compatible)).not.toContain("Орієнтири запису");
    expect(build(noSolution)).not.toContain("Орієнтири запису");
  });
});

describe("категорії, заміни, пакети, перетини", () => {
  const html = build(compatible);
  const details = compatible.details!;

  it("пояснення дисциплін і умови пакета — дослівно з DTO", () => {
    for (const d of details.disciplineAnalysis) expect(html).toContain(d.explanation);
    for (const p of details.linkedPackages) expect(html).toContain(p.explanation);
    expect(html).toContain("Приклад перевіреного пакета");
  });

  it("перетини з видом, інтервалом і неминучістю", () => {
    expect(html).toContain("Альтернативні групи однієї дисципліни");
    expect(html).toContain("Можна уникнути іншим поєднанням");
    for (const o of details.calendarOverlaps) expect(html).toContain(o.explanation);
  });

  it("без слів про приклад чи діагностичний план", () => {
    expect(html).not.toMatch(/діагностичн/i);
    expect(html).not.toMatch(/приклад (сумісного )?плану/i);
  });

  it("за відсутності спільного рішення залишкові конфлікти пакетів виводяться", () => {
    const h = build(noSolution);
    for (const p of noSolution.details!.linkedPackages) for (const r of p.remainingConflicts) expect(h).toContain(r.explanation);
  });
});
