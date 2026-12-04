import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import { DATA_PREP } from "../lib/serviceScope";
import InpUpload from "./InpUpload";
import PrivacyNote from "./PrivacyNote";
import ScheduleUpload from "./ScheduleUpload";

// Останній раунд UX /add: вирівнювання заголовків карток, компактні помилки імпорту з «Замінити» в основному рядку,
// одна спільна примітка про ручне додавання, коротші акордеони. Решту покривають наявні тести.

const render = (ui: ReactElement) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

const file = (over: Partial<FileDTO>): FileDTO => ({
  id: "1",
  filename: "plan.pdf",
  sourceType: "INP",
  format: "PDF",
  generation: 1,
  status: "PROCESSED",
  periodConfirmed: true,
  warnings: [],
  error: null,
  ...over,
});
const schedule = (id = "s1", over: Partial<FileDTO> = {}) =>
  file({ id, filename: `Розклад ${id}.xlsx`, sourceType: "SCHEDULE", format: "XLSX", ...over });
const failedSchedule = (id = "s1", message = "Семестр не збігається.") =>
  schedule(id, { status: "FAILED", error: { code: "FILE_PERIOD_MISMATCH", message, details: [] } });

const inp = (f?: FileDTO) => render(<InpUpload file={f} revision={1} onChanged={() => {}} />);
const sch = (files: FileDTO[], inpReady = true) =>
  render(<ScheduleUpload files={files} revision={1} inpReady={inpReady} onChanged={() => {}} />);

const HEADER = /<div class="space-y-2"><div class="([^"]*)"><h2 class="([^"]*)">/;
const CARD = /^<div class="([^"]*)"/;
const cls = (m: RegExpExecArray | null, i: number) => new Set((m?.[i] ?? "").split(/\s+/).filter(Boolean));

describe("заголовки карток: однакова висота рядка незалежно від бейджів", () => {
  const states: [string, string, string][] = [
    ["порожній стан", inp(), sch([])],
    ["після завантаження (бейджі)", inp(file({})), sch([schedule()])],
  ];

  it.each(states)("%s: рядок заголовка й сам заголовок мають однакові класи в обох картках", (_n, a, b) => {
    expect(cls(HEADER.exec(a), 1)).toEqual(cls(HEADER.exec(b), 1));
    expect(cls(HEADER.exec(a), 2)).toEqual(cls(HEADER.exec(b), 2));
  });

  it("висота рядка заголовка фіксована знизу (min-h-6), тож поява бейджа її не змінює", () => {
    for (const html of [inp(), inp(file({})), sch([]), sch([schedule()])]) {
      expect(cls(HEADER.exec(html), 1).has("min-h-6")).toBe(true);
    }
  });

  it("картки мають однаковий вертикальний ритм (відступ між блоками)", () => {
    for (const html of [inp(), inp(file({})), sch([]), sch([schedule()])]) {
      expect(cls(CARD.exec(html), 1).has("space-y-3.5")).toBe(true);
    }
  });

  it("опис під заголовком однаковий у картках: ті самі класи", () => {
    const d = (html: string) => /<\/div><p[^>]*class="([^"]*)"[^>]*>(?:PDF з експорту САЗ|XLSX або DOCX)/.exec(html);
    const a = d(inp(file({}))) ?? d(inp());
    const b = d(sch([schedule()])) ?? d(sch([]));
    expect(cls(a, 1)).toEqual(cls(b, 1));
  });

  it("картки не розтягуються: після завантаження немає mt-auto/flex-1 на картці", () => {
    for (const html of [inp(file({})), sch([schedule()])]) {
      expect(html.match(/^<div class="([^"]*)"/)?.[1]).not.toMatch(/\bh-full\b|\bflex-1\b/);
    }
  });
});

describe("рядок FAILED-розкладу: компактна помилка", () => {
  const html = sch([failedSchedule()]);

  it("«Замінити» стоїть в основному рядку файлу, до блоку з причиною", () => {
    expect(html.indexOf("Замінити<input")).toBeGreaterThan(-1);
    expect(html.indexOf("Замінити<input")).toBeLessThan(html.indexOf("border-err-bd"));
  });

  it("у блоці лише причина: без кнопки, посилань і поради про ручне додавання", () => {
    const reason = /<p class="([^"]*border-err-bd[^"]*)">([^<]*)<\/p>/.exec(html);
    expect(reason?.[2]).toBe("Семестр не збігається.");
    expect(reason?.[1]).toContain("text-err-fg");
  });

  it("менш насичений червоний: рамка й текст токенами помилки, без суцільної заливки bg-err-bg", () => {
    expect(html).toContain("border-err-bd");
    expect(html).not.toContain("bg-err-bg");
  });

  it("розташування «Замінити» однакове для опрацьованого й невдалого файлу (в тому ж верхньому рядку)", () => {
    const top = (h: string) => /<li[^>]*><div class="([^"]*)">/.exec(h)?.[1];
    expect(top(html)).toBe(top(sch([schedule()])));
    expect(sch([schedule()]).indexOf("Замінити<input")).toBeLessThan(sch([schedule()]).indexOf("</li>"));
  });

  it("повторюваного «Або додайте групи й заняття…» у повідомленні немає", () => {
    expect(html).not.toContain("Або додайте");
  });
});

describe("спільна примітка про ручне додавання", () => {
  const note = "Відсутні групи й заняття можна додати вручну";

  it("одна на весь список, навіть якщо неопрацьованих файлів кілька", () => {
    const text = plain(sch([failedSchedule("1"), failedSchedule("2")]));
    expect(text.split(note)).toHaveLength(2);
  });

  it("за готового ІНП — з посиланням на /check", () => {
    const html = sch([failedSchedule()], true);
    expect(plain(html)).toContain(`${note} під час перевірки даних`);
    expect(html.match(/href="\/check"/g)).toHaveLength(1);
  });

  it("поки ІНП не опрацьовано — без посилання, з поясненням умови", () => {
    const html = sch([failedSchedule()], false);
    expect(plain(html)).toContain(note);
    expect(plain(html)).toContain("коли ІНП буде опрацьовано");
    expect(html).not.toContain('href="/check"');
  });

  it("немає неопрацьованих файлів — немає примітки", () => {
    expect(plain(sch([schedule()]))).not.toContain(note);
    expect(plain(sch([]))).not.toContain(note);
  });

  it("неопрацьований файл у згорнутій частині списку теж викликає примітку", () => {
    const files = [schedule("1"), schedule("2"), schedule("3"), failedSchedule("4")];
    expect(plain(sch(files))).toContain(note);
  });
});

describe("акордеони: коротший текст зі збереженими гарантіями", () => {
  it("довідка «Які файли потрібні» (спільна для / і /add) стала коротшою", () => {
    const total = [...DATA_PREP.items, ...DATA_PREP.structure, ...DATA_PREP.unsupported, ...DATA_PREP.rules].join("").length;
    // Було 941; 880 вистачало, доки «Календарні додатки» не уточнено до «автоматичне опрацювання не підтримується» (US-01).
    expect(total).toBeLessThanOrEqual(910);
  });

  it("«Як обробляються ваші дані» стала коротшою, гарантії лишаються", () => {
    const items = [...render(<PrivacyNote />).matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => plain(m[1] ?? "").trim());
    expect(items).toHaveLength(4);
    // Було ~430; 400 вистачало, доки текст не містив мети зчитування («щоб показати перелік…», US-02 «для чого»).
    expect(items.join("").length).toBeLessThanOrEqual(430);
  });
});
