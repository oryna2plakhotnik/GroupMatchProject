import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import InpUpload from "./InpUpload";
import ScheduleUpload from "./ScheduleUpload";

// Фінальні UX-правки /add: назви й описи карток, єдина дія «Замінити», коротке застереження про заміну ІНП,
// стабільна висота під час завантаження. Наявні тести ScheduleUpload/replaceProcessed/UploadCards.layout покривають решту.

const render = (ui: ReactElement, client = new QueryClient()) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

function busyClient(): QueryClient {
  const client = new QueryClient();
  void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>(() => {}) }).execute(undefined);
  return client;
}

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

describe("картка ІНП: назви й опис", () => {
  const html = render(<InpUpload file={undefined} revision={1} onChanged={() => {}} />);

  it("заголовок «1. Ваш ІНП» без «(PDF)», опис «PDF з експорту САЗ»", () => {
    expect(html).toContain("1. Ваш ІНП");
    expect(html).not.toContain("(PDF)");
    expect(html).toContain("PDF з експорту САЗ");
    expect(html).not.toContain("Файл індивідуального навчального плану");
  });

  it("кнопка лишається «Завантажити ІНП»", () => {
    expect(html).toContain("Завантажити ІНП");
  });
});

describe("картка розкладів: кнопка додавання", () => {
  const sch = (files: FileDTO[]) => render(<ScheduleUpload files={files} revision={1} inpReady onChanged={() => {}} />);

  it("до першого завантаження — «Завантажити розклади»", () => {
    const html = sch([]);
    expect(html).toContain("Завантажити розклади");
    expect(html).not.toMatch(/Додати розклад/);
  });

  it("після першого завантаження — «Додати розклади», без «Додати ще розклад»", () => {
    const html = sch([schedule()]);
    expect(html).toContain("Додати розклади");
    expect(html).not.toContain("Додати ще розклад");
    expect(html).not.toContain("Завантажити розклади");
  });
});

describe("заміна: єдина видима назва «Замінити»", () => {
  it("розклад: FAILED і опрацьований мають однакову видиму дію, а доступна назва каже, який файл", () => {
    for (const f of [failedSchedule(), schedule()]) {
      const html = render(<ScheduleUpload files={[f]} revision={1} inpReady onChanged={() => {}} />);
      expect(html).toMatch(/>Замінити<input/);
      expect(html).toContain('aria-label="Замінити файл: Розклад 1.xlsx"');
      expect(html).not.toContain("Замінити файл<input");
    }
  });

  it("ІНП: видиме «Замінити», доступна назва «Замінити файл ІНП»; для FAILED так само", () => {
    for (const status of ["PROCESSED", "FAILED"] as const) {
      const f = file({ status, error: status === "FAILED" ? { code: "FILE_UNREADABLE", message: "Помилка.", details: [] } : null });
      const html = render(<InpUpload file={f} revision={1} onChanged={() => {}} />);
      expect(html).toMatch(/>Замінити<span[^>]*sr-only[^>]*> файл ІНП<\/span>/);
      expect(html).not.toContain("Завантажити новий ІНП");
    }
  });
});

describe("застереження під завантаженим ІНП", () => {
  it("коротке, але детерміноване: «скине підтвердження» і «очистить результат аналізу» (api.md §6) + згадка про попередження (US-05.2)", () => {
    const html = render(<InpUpload file={file({})} revision={1} onChanged={() => {}} />);
    expect(html).toContain("Заміна ІНП скине підтвердження переліку й очистить результат аналізу");
    expect(html).not.toContain("може скинути");
    expect(html).toContain("перед заміною буде попередження");
  });

  it("для FAILED-ІНП застереження про наслідки не показується (як і раніше)", () => {
    const failed = file({ status: "FAILED", error: { code: "FILE_UNREADABLE", message: "Помилка.", details: [] } });
    expect(render(<InpUpload file={failed} revision={1} onChanged={() => {}} />)).not.toContain("Заміна ІНП може");
  });
});

describe("FAILED-рядок розкладу: причина, заміна й ручне додавання лишаються", () => {
  const html = render(<ScheduleUpload files={[failedSchedule()]} revision={1} inpReady onChanged={() => {}} />);

  it("є причина, кнопка заміни й посилання на /check", () => {
    expect(html).toContain("Семестр не збігається.");
    expect(html).toMatch(/>Замінити<input/);
    expect(html.replace(/<[^>]+>/g, "")).toContain("Відсутні групи й заняття можна додати вручну");
    expect(html).toContain('href="/check"');
  });
});

describe("стабільна висота під час завантаження", () => {
  it("підказка про іншу дію з даними не додає рядка в картку розкладів (лише для допоміжних технологій)", () => {
    const html = render(<ScheduleUpload files={[]} revision={1} inpReady={false} onChanged={() => {}} />, busyClient());
    expect(html).toMatch(/<p[^>]*sr-only[^>]*>Зачекайте, поки завершиться інша дія з даними\./);
  });

  it("кнопка вибору під час іншої дії виглядає неактивною (колір тексту, не opacity — заборонено дизайн-системою)", () => {
    const html = render(<ScheduleUpload files={[]} revision={1} inpReady={false} onChanged={() => {}} />, busyClient());
    expect(html).toMatch(/<label[^>]*aria-disabled="true"[^>]*aria-disabled:text-muted/);
    expect(html).not.toContain("opacity");
  });
});

const fsModule = "node:fs";
const fs = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(p: URL, enc: string): string };
const indexCss = fs.readFileSync(new URL("../index.css", import.meta.url), "utf-8");

describe("смуги прокрутки", () => {
  it("узгоджені з темною темою токенами дизайн-системи, без залежностей", () => {
    expect(indexCss).toContain("scrollbar-color");
    expect(indexCss).toContain("scrollbar-width");
    expect(indexCss).toMatch(/scrollbar-color:[^;]*theme\(/);
  });
});
