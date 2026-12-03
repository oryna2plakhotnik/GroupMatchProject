import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO, FileUploadItem } from "../api";
import { attentionGroups, uploadResultLines } from "../lib/uploadResults";
import { hiddenFilesNotice } from "../lib/scheduleFiles";
import DataPrepGuide from "./DataPrepGuide";
import PrivacyNote from "./PrivacyNote";
import ScheduleUpload, { ReplaceButton } from "./ScheduleUpload";
import UploadAttention from "./UploadAttention";
import scheduleSource from "./ScheduleUpload.tsx?raw";

// Фінальний раунд /add: компактне повідомлення про повтор, лавандова «Замінити», коротке попередження про приховані
// файли, спільні стилі списків акордеонів. Серверний текст повтору (`warning.message`) не парситься й не підміняється:
// заголовок — підпис за структурованим кодом `DUPLICATE_FILE`, як підписи станів у lib/labels.ts.

const render = (ui: ReactElement) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const file = (id: string, filename: string, status: FileDTO["status"] = "PROCESSED"): FileDTO => ({
  id,
  filename,
  sourceType: "SCHEDULE",
  format: "XLSX",
  generation: 1,
  status,
  periodConfirmed: status !== "FAILED",
  warnings: [],
  error: status === "FAILED" ? { code: "FILE_PERIOD_MISMATCH", message: "Семестр не збігається.", details: [] } : null,
});
const present = (clientFileId: string, existingFileId: string, message = "Цей файл уже додано."): FileUploadItem => ({
  clientFileId,
  outcome: "ALREADY_PRESENT",
  existingFileId,
  warning: { code: "DUPLICATE_FILE", message },
});

describe("повторне завантаження: заголовок і короткий текст", () => {
  const ok = file("f2", "Розклад 2.xlsx");

  it("заголовок «Файл уже додано», текст «вибрана назва — Розклад N»", () => {
    const [line] = uploadResultLines(["c1"], ["schedule_sample.xlsx"], [present("c1", "f2")], [ok], {});
    expect(line?.heading).toBe("Файл уже додано");
    expect(line?.detail).toBe("schedule_sample.xlsx — Розклад 2");
  });

  it("заголовок береться за кодом, а не з розбору серверного тексту; серверний текст лишається в `text`", () => {
    const [line] = uploadResultLines(["c1"], ["a.xlsx"], [present("c1", "f2", "Інший текст сервера.")], [ok], {});
    expect(line?.heading).toBe("Файл уже додано");
    expect(line?.text).toContain("Інший текст сервера.");
  });

  it("повтор неопрацьованого файлу: коротка підказка про заміну в рядку нижче", () => {
    const failed = file("f3", "Розклад 3.xlsx", "FAILED");
    const [line] = uploadResultLines(["c1"], ["копія.xlsx"], [present("c1", "f3")], [failed], {});
    expect(line?.detail).toBe("копія.xlsx — Розклад 3 (не опрацьовано, замініть його нижче)");
  });

  it("невідомий результат: свій заголовок і текст без дублювання", () => {
    const [line] = uploadResultLines(["c1"], ["a.xlsx"], [], [], {});
    expect(line?.heading).toBe("Результат невідомий");
    expect(line?.detail).toBe("a.xlsx — оновіть сторінку й перевірте перелік розкладів");
  });

  it("створений файл не має ні заголовка, ні тексту для окремого блоку", () => {
    const created: FileUploadItem = { clientFileId: "c1", outcome: "CREATED", file: ok };
    const [line] = uploadResultLines(["c1"], ["a.xlsx"], [created], [], {});
    expect(line?.heading).toBeUndefined();
    expect(line?.needsAttention).toBeUndefined();
  });
});

describe("пакетне завантаження: групи повідомлень", () => {
  const a = file("f2", "Розклад 2.xlsx");
  const b = file("f3", "Розклад 3.xlsx");

  it("кілька повторів — одна група з множинним заголовком і окремим рядком на кожен файл", () => {
    const lines = uploadResultLines(["c1", "c2"], ["a.xlsx", "b.xlsx"], [present("c1", "f2"), present("c2", "f3")], [a, b], {});
    expect(attentionGroups(lines)).toEqual([
      { heading: "Файли вже додано", details: ["a.xlsx — Розклад 2", "b.xlsx — Розклад 3"] },
    ]);
  });

  it("повтор і невідомий результат — окремі групи в порядку вибору; створені файли не потрапляють", () => {
    const created: FileUploadItem = { clientFileId: "c2", outcome: "CREATED", file: file("f9", "Розклад 9.xlsx") };
    const lines = uploadResultLines(["c1", "c2", "c3"], ["a.xlsx", "n.xlsx", "x.xlsx"], [present("c1", "f2"), created], [a], {});
    expect(attentionGroups(lines).map((g) => g.heading)).toEqual(["Файл уже додано", "Результат невідомий"]);
  });

  it("лише створені файли — груп немає", () => {
    const created: FileUploadItem = { clientFileId: "c1", outcome: "CREATED", file: a };
    expect(attentionGroups(uploadResultLines(["c1"], ["a.xlsx"], [created], [], {}))).toEqual([]);
  });

  it("блок у картці: один файл — заголовок і короткий рядок, без «Файл 1 із вашого завантаження» та серверного тексту", () => {
    const lines = uploadResultLines(["c1"], ["schedule_sample.xlsx"], [present("c1", "f2")], [a], {});
    const html = render(<UploadAttention lines={lines} />);
    expect(plain(html)).toContain("Файл уже додано");
    expect(plain(html)).toContain("schedule_sample.xlsx — Розклад 2");
    expect(html).not.toContain("із вашого завантаження");
    expect(html).not.toContain("Цей файл уже додано");
  });

  it("ScheduleUpload показує саме цей блок, а не старий список «Результат завантаження»", () => {
    expect(scheduleSource).toContain("<UploadAttention");
    expect(scheduleSource).not.toContain('title="Результат завантаження"');
  });
});

describe("«Замінити»: лавандовий колір незалежно від статусу", () => {
  const LABEL = /<label class="([^"]+)">Замінити</;
  const set = (html: string) => new Set((LABEL.exec(html)?.[1] ?? "").split(/\s+/));
  const sch = (f: FileDTO) => render(<ScheduleUpload files={[f]} revision={1} inpReady onChanged={() => {}} />);

  it("FAILED і опрацьований розклад мають однаковий акцентний стиль; червоного кольору на дії немає", () => {
    const failed = set(sch(file("1", "Розклад 1.xlsx", "FAILED")));
    expect(failed).toEqual(set(sch(file("1", "Розклад 1.xlsx"))));
    expect(failed.has("text-accent")).toBe(true);
    expect(failed.has("text-err-fg")).toBe(false);
  });

  it("помилка лишається червоною: причина й іконка статусу", () => {
    const html = sch(file("1", "Розклад 1.xlsx", "FAILED"));
    expect(html).toMatch(/<p class="[^"]*border-err-bd[^"]*text-err-fg[^"]*">Семестр не збігається\.<\/p>/);
    expect(html).toMatch(/<svg[^>]*text-err-fg[^>]*>/);
  });

  it("поза /add (діалог неопрацьованих файлів у червоному блоці) колір за замовчуванням не змінюється", () => {
    const html = render(
      <ReplaceButton file={file("1", "Р.xlsx", "FAILED")} title="Р.xlsx" revision={1} busy={false} onReplaced={() => {}} onChanged={() => {}} />,
    );
    expect(set(html).has("text-err-fg")).toBe(true);
  });
});

describe("hiddenFilesNotice: «Не опрацьовано ще N файлів»", () => {
  const tail = "Розгорніть список, щоб переглянути причини.";

  it("немає проблемних прихованих файлів — немає повідомлення", () => {
    expect(hiddenFilesNotice(0, 0)).toBeNull();
  });

  it.each([
    [1, "Не опрацьовано ще 1 файл."],
    [2, "Не опрацьовано ще 2 файли."],
    [4, "Не опрацьовано ще 4 файли."],
    [5, "Не опрацьовано ще 5 файлів."],
    [11, "Не опрацьовано ще 11 файлів."],
    [12, "Не опрацьовано ще 12 файлів."],
    [21, "Не опрацьовано ще 21 файл."],
    [22, "Не опрацьовано ще 22 файли."],
  ])("не опрацьовано: %i", (n, sentence) => {
    expect(hiddenFilesNotice(n, 0)).toBe(`${sentence} ${tail}`);
  });

  it("з попередженнями та обидва види", () => {
    expect(hiddenFilesNotice(0, 3)).toBe(`Опрацьовано з попередженнями ще 3 файли. ${tail}`);
    expect(hiddenFilesNotice(1, 2)).toBe(`Не опрацьовано ще 1 файл. Опрацьовано з попередженнями ще 2 файли. ${tail}`);
  });
});

describe("акордеони: спільні стилі списків", () => {
  const privacy = render(<PrivacyNote />);
  const guide = render(<DataPrepGuide collapsible />);
  const listClasses = (html: string) => [...html.matchAll(/<ul class="([^"]*)"/g)].map((m) => m[1]);

  it("усі списки обох акордеонів мають однаковий клас (відступ маркерів і тексту, розмір, колір)", () => {
    const all = new Set([...listClasses(privacy), ...listClasses(guide)]);
    expect(all.size).toBe(1);
  });

  it("обгортка вмісту однакова: один горизонтальний відступ, тож маркери лівої колонки збігаються", () => {
    expect(privacy).toContain('</summary><div class="px-4 pb-4">');
    expect(guide).toContain('</summary><div class="px-4 pb-4">');
  });
});
