import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import InpUpload from "./InpUpload";
import ScheduleUpload from "./ScheduleUpload";

// UX /add: картки завантаження. Наявні вимоги (заміна, FAILED, попередження) перевіряють ScheduleUpload.test.tsx
// і replaceProcessed.test.tsx; тут лише нове: прибраний дублюючий текст, обрізання назв, вирівнювання кнопок.

const render = (ui: ReactElement) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

const file = (over: Partial<FileDTO>): FileDTO => ({
  id: "1",
  filename: "inp_sample_autumn_2025_2026_naukma_fi.pdf",
  sourceType: "INP",
  format: "PDF",
  generation: 1,
  status: "PROCESSED",
  periodConfirmed: true,
  warnings: [],
  error: null,
  ...over,
});

const UPLOAD_ICON = /<svg[^>]*>\s*<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/;

describe("InpUpload", () => {
  const inpEmpty = () => render(<InpUpload file={undefined} revision={1} onChanged={() => {}} />);

  it("початковий стан: немає тексту про скани й фото (він в акордеоні «Які файли потрібні»)", () => {
    expect(inpEmpty()).not.toContain("Скани й фото");
    expect(inpEmpty()).toContain("Завантажити ІНП");
  });

  it("початковий стан: кнопка притиснута донизу картки, щоб вирівнюватися з кнопкою розкладів", () => {
    expect(inpEmpty()).toMatch(/!mt-auto/);
  });

  it("початковий стан: однакова іконка завантаження з кнопкою розкладів", () => {
    const sch = render(<ScheduleUpload files={[]} revision={1} inpReady={false} onChanged={() => {}} />);
    expect(inpEmpty()).toMatch(UPLOAD_ICON);
    expect(sch).toMatch(UPLOAD_ICON);
  });

  it("опрацьований файл: назва з повним title і незнищуваним розширенням; заміна й застереження лишаються", () => {
    const html = render(<InpUpload file={file({})} revision={1} onChanged={() => {}} />);
    expect(html).toContain('title="inp_sample_autumn_2025_2026_naukma_fi.pdf"');
    expect(html).toMatch(/<span[^>]*shrink-0[^>]*>\.pdf<\/span>/);
    expect(html).toContain("Завантажити новий ІНП");
    expect(html).toContain("Заміна ІНП скине підтвердження");
  });
});

describe("ScheduleUpload", () => {
  const sch = (files: FileDTO[]) => render(<ScheduleUpload files={files} revision={1} inpReady onChanged={() => {}} />);
  const row = (id: string, over: Partial<FileDTO> = {}) =>
    file({ id, sourceType: "SCHEDULE", format: "XLSX", filename: `Розклад ${id}.xlsx`, ...over });

  it("початковий стан: кнопка розкладів притиснута донизу, а порожні області стану не додають відступів під нею", () => {
    const html = sch([]);
    expect(html).toMatch(/!mt-auto/);
    expect(html).toMatch(/role="status"[^>]*empty:!mt-0/);
  });

  it("рядок файлу: назва з title й розширенням, статус текстом", () => {
    const html = sch([row("1")]);
    expect(html).toContain('title="Розклад 1.xlsx"');
    expect(html).toMatch(/<span[^>]*shrink-0[^>]*>\.xlsx<\/span>/);
    expect(html).toContain("Опрацьовано");
  });

  it("Alert «Результат завантаження» не показується, поки немає результатів, що потребують уваги", () => {
    expect(sch([row("1")])).not.toContain("Результат завантаження");
  });
});
