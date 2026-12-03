import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import { hiddenFilesNotice } from "../lib/scheduleFiles";
import DataPrepGuide from "./DataPrepGuide";
import InpUpload from "./InpUpload";
import PrivacyNote from "./PrivacyNote";
import ScheduleUpload from "./ScheduleUpload";

// Косметичні правки /add (фінальний раунд): типографіка акордеонів, вирівняні описи, єдиний стиль «Замінити»,
// природне попередження про приховані файли, без дубльованої іконки помилки.

const render = (ui: ReactElement) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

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
const schedule = (over: Partial<FileDTO> = {}) =>
  file({ id: "s1", filename: "Розклад 1.xlsx", sourceType: "SCHEDULE", format: "XLSX", ...over });
const failedSchedule = () =>
  schedule({ status: "FAILED", error: { code: "FILE_UNREADABLE", message: "Семестр не збігається.", details: [] } });
const failedInp = () =>
  file({ status: "FAILED", error: { code: "FILE_UNREADABLE", message: "Помилка.", details: [] } });

const classesOf = (html: string, re: RegExp): Set<string> => {
  const m = re.exec(html);
  expect(m, `немає збігу ${re}`).toBeTruthy();
  return new Set((m?.[1] ?? "").split(/\s+/).filter(Boolean));
};

describe("акордеони: однакова типографіка", () => {
  const privacy = render(<PrivacyNote />);
  const guide = render(<DataPrepGuide collapsible />);
  const lists = (html: string) => [...html.matchAll(/<ul class="([^"]*)"/g)].map((m) => m[1] ?? "");

  it("основний вміст обох — другорядний токен, однаковий розмір і міжрядковий інтервал", () => {
    for (const html of [privacy, guide]) {
      expect(lists(html).length).toBeGreaterThan(0);
      for (const cls of lists(html)) {
        expect(cls).toContain("text-small");
        expect(cls).toContain("text-muted");
        expect(cls).not.toContain("text-ink");
        expect(cls).toContain("space-y-1.5");
      }
    }
  });

  it("підзаголовки довідки — основний світлий текст", () => {
    const headings = [...guide.matchAll(/<h3 class="([^"]*)"/g)].map((m) => m[1] ?? "");
    expect(headings.length).toBeGreaterThan(0);
    for (const cls of headings) expect(cls).toContain("text-ink");
  });

  it("заголовки (summary) однакового розміру й інтервалу, світлі", () => {
    for (const html of [privacy, guide]) {
      const cls = /<summary class="([^"]*)"/.exec(html)?.[1] ?? "";
      expect(cls).toContain("text-[14px]");
      expect(cls).toContain("leading-5");
      expect(cls).toContain("font-semibold");
      expect(cls).not.toContain("text-muted");
    }
  });

  it("за замовчуванням обидва згорнуті", () => {
    for (const html of [privacy, guide]) {
      expect(html).toContain("<details");
      expect(html).not.toMatch(/<details[^>]*\sopen/);
    }
  });
});

describe("початковий стан: описи карток на одному рівні", () => {
  it("в обох картках заголовок і опис у спільному блоці з однаковим відступом", () => {
    const inp = render(<InpUpload file={undefined} revision={1} onChanged={() => {}} />);
    const sch = render(<ScheduleUpload files={[]} revision={1} inpReady={false} onChanged={() => {}} />);
    expect(inp).toMatch(/<div class="space-y-2"><div[^>]*><h2[^>]*>1\. Ваш ІНП<\/h2>[\s\S]*?<\/div><p[^>]*>PDF з експорту САЗ<\/p>/);
    expect(sch).toMatch(
      /<div class="space-y-2"><div[^>]*><h2[^>]*>2\. Розклади факультетів<\/h2>[\s\S]*?<\/div><p[^>]*id="schedule-upload-hint"/,
    );
  });
});

describe("«Замінити»: єдиний стиль для ІНП і розкладів", () => {
  const LABEL = /<label class="([^"]+)">Замінити</;
  const inpOk = render(<InpUpload file={file({})} revision={1} onChanged={() => {}} />);
  const schOk = render(<ScheduleUpload files={[schedule()]} revision={1} inpReady onChanged={() => {}} />);

  it("опрацьовані файли: ті самі класи (розмір, підкреслення, колір, фокус, курсор)", () => {
    expect(classesOf(inpOk, LABEL)).toEqual(classesOf(schOk, LABEL));
  });

  it("стиль: акцентний колір, підкреслення, видимий фокус", () => {
    const cls = classesOf(schOk, LABEL);
    expect(cls.has("text-accent")).toBe(true);
    expect(cls.has("underline")).toBe(true);
    expect(cls.has("focus-within:outline-accent")).toBe(true);
  });

  it("FAILED-розклад у червоному блоці лишає колір помилки; ІНП FAILED — акцентний; решта класів однакова", () => {
    const failed = classesOf(render(<ScheduleUpload files={[failedSchedule()]} revision={1} inpReady onChanged={() => {}} />), LABEL);
    const base = classesOf(schOk, LABEL);
    expect(failed.has("text-err-fg")).toBe(true);
    expect(failed.has("text-accent")).toBe(false);
    for (const c of base) if (c !== "text-accent") expect(failed.has(c), c).toBe(true);
    expect(classesOf(render(<InpUpload file={failedInp()} revision={1} onChanged={() => {}} />), LABEL).has("text-accent")).toBe(true);
  });

  it("семантика й доступні назви лишаються", () => {
    expect(inpOk).toContain("файл ІНП</span>");
    expect(schOk).toContain('aria-label="Замінити файл: Розклад 1.xlsx"');
  });
});

describe("hiddenFilesNotice: природне формулювання з відмінюванням", () => {
  const tail = "Розгорніть список, щоб переглянути причини.";

  it("немає прихованих проблемних файлів — немає повідомлення", () => {
    expect(hiddenFilesNotice(0, 0)).toBeNull();
  });

  it.each([
    [1, "1 прихований файл не опрацьовано."],
    [2, "2 приховані файли не опрацьовано."],
    [4, "4 приховані файли не опрацьовано."],
    [5, "5 прихованих файлів не опрацьовано."],
    [11, "11 прихованих файлів не опрацьовано."],
    [12, "12 прихованих файлів не опрацьовано."],
    [21, "21 прихований файл не опрацьовано."],
    [22, "22 приховані файли не опрацьовано."],
  ])("не опрацьовано: %i", (n, sentence) => {
    expect(hiddenFilesNotice(n, 0)).toBe(`${sentence} ${tail}`);
  });

  it("лише з попередженнями", () => {
    expect(hiddenFilesNotice(0, 1)).toBe(`1 прихований файл опрацьовано з попередженнями. ${tail}`);
    expect(hiddenFilesNotice(0, 3)).toBe(`3 приховані файли опрацьовано з попередженнями. ${tail}`);
  });

  it("обидва види: окремі речення, один заклик розгорнути список", () => {
    expect(hiddenFilesNotice(1, 2)).toBe(
      `1 прихований файл не опрацьовано. 2 приховані файли опрацьовано з попередженнями. ${tail}`,
    );
  });

  it("у картці розкладів показується нове формулювання зі старим змістом (кількість по видах)", () => {
    const files = [schedule({ id: "1" }), schedule({ id: "2" }), failedSchedule(), schedule({ id: "4", status: "FAILED" }), schedule({ id: "5" })];
    const html = render(<ScheduleUpload files={files} revision={1} inpReady onChanged={() => {}} />);
    expect(html).toContain("2 приховані файли не опрацьовано.");
    expect(html).not.toContain("Серед схованих файлів");
  });
});

describe("рядок FAILED-розкладу: без дубльованої іконки помилки", () => {
  it("іконка x-circle лише одна — біля назви файлу; причина, заміна й посилання на місці", () => {
    const html = render(<ScheduleUpload files={[failedSchedule()]} revision={1} inpReady onChanged={() => {}} />);
    expect(html.match(/M9 9l6 6M15 9l-6 6/g)).toHaveLength(1);
    expect(html).toContain("Семестр не збігається.");
    expect(html).toMatch(/>Замінити<input/);
    expect(html).toContain('href="/check"');
  });
});
