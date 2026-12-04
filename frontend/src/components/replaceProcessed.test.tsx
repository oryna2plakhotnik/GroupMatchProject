import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import InpUpload from "./InpUpload";
import ScheduleUpload from "./ScheduleUpload";

// 8.4: опрацьований файл можна замінити (підтвердження втрати правок — у діалозі). Підпис відрізняється від
// «Замінити файл» для FAILED (наявні тести ScheduleUpload вимагають, щоб той підпис був лише біля FAILED).
const file = (over: Partial<FileDTO>): FileDTO => ({
  id: "f1",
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

function busyClient(): QueryClient {
  const client = new QueryClient();
  void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>(() => {}) }).execute(undefined);
  return client;
}

const render = (ui: ReactElement, client = new QueryClient()) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

describe("заміна опрацьованого ІНП", () => {
  it.each(["PROCESSED", "PROCESSED_WITH_WARNINGS"] as const)("%s: є «Замінити» з доступною назвою «Замінити файл ІНП»", (status) => {
    const html = render(<InpUpload file={file({ status })} revision={1} onChanged={() => {}} />);
    expect(html).toContain(">Замінити<span");
    expect(html).toContain("файл ІНП");
  });

  it("під час мутації вибір нового файлу aria-disabled", () => {
    const html = render(<InpUpload file={file({})} revision={1} onChanged={() => {}} />, busyClient());
    expect(html).toContain('aria-disabled="true"');
  });
});

describe("заміна опрацьованого розкладу", () => {
  const schedule = (status: FileDTO["status"]) => file({ id: "s1", filename: "Розклад.xlsx", sourceType: "SCHEDULE", format: "XLSX", status });

  it.each(["PROCESSED", "PROCESSED_WITH_WARNINGS"] as const)("%s: є «Замінити» з доступною назвою про цей файл", (status) => {
    const html = render(<ScheduleUpload files={[schedule(status)]} revision={1} inpReady onChanged={() => {}} />);
    expect(html).toMatch(/>Замінити<input/);
    expect(html).toContain('aria-label="Замінити файл: Розклад.xlsx"');
  });

  it("старий підпис «Завантажити новий файл» більше не показується", () => {
    const html = render(<ScheduleUpload files={[schedule("PROCESSED")]} revision={1} inpReady onChanged={() => {}} />);
    expect(html).not.toContain("Завантажити новий файл");
  });
});

describe("заміна лише для файлів з остаточним станом", () => {
  it("ІНП у стані PROCESSING не має кнопки заміни", () => {
    const html = render(<InpUpload file={file({ status: "PROCESSING" as FileDTO["status"] })} revision={1} onChanged={() => {}} />);
    expect(html).not.toMatch(/>Замінити</);
  });

  it("розклад у стані PROCESSING не має кнопки заміни", () => {
    const processing = file({ id: "s1", filename: "Р.xlsx", sourceType: "SCHEDULE", format: "XLSX", status: "PROCESSING" as FileDTO["status"] });
    const html = render(<ScheduleUpload files={[processing]} revision={1} inpReady onChanged={() => {}} />);
    expect(html).not.toMatch(/>Замінити</);
  });

  it("для опрацьованого ІНП поруч із кнопкою є підказка про скидання підтверджень", () => {
    const html = render(<InpUpload file={file({})} revision={1} onChanged={() => {}} />);
    expect(html).toContain("скине підтвердження");
    expect(html).toContain("перед заміною буде попередження");
  });
});
