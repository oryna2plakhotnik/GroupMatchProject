import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import { FILE_NAME_NOT_STORED_NOTE } from "../lib/scheduleFiles";
import ScheduleUpload from "./ScheduleUpload";

// Рендер у рядок (середовище node, без jsdom): початковий вигляд блоку розкладів на /add.
// Вимоги Епіку 4 §6.5: FAILED-файл має кнопку «Замінити файл» і посилання на ручне додавання; пояснення, що назву
// файлу сервер не зберігає, показується, поки назву не відомо.

function file(over: Partial<FileDTO> & { id: string }): FileDTO {
  return {
    filename: `Розклад ${over.id}.xlsx`,
    sourceType: "SCHEDULE",
    format: "XLSX",
    generation: 1,
    status: "PROCESSED",
    periodConfirmed: true,
    warnings: [],
    error: null,
    ...over,
  };
}

const failed = (id: string): FileDTO =>
  file({ id, status: "FAILED", error: { code: "FILE_UNREADABLE", message: "Файл не вдалося прочитати.", details: [] } });
const warned = (id: string): FileDTO =>
  file({
    id,
    status: "PROCESSED_WITH_WARNINGS",
    warnings: [{ code: "MISSING_FIELD", message: "Увага.", recordIds: [], location: null }],
  });

const plain = (h: string) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

function render(files: FileDTO[], inpReady = true): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ScheduleUpload files={files} revision={1} inpReady={inpReady} onChanged={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ScheduleUpload: FAILED-файл", () => {
  it("має видиму кнопку «Замінити» з доступною назвою «Замінити файл: …» (WCAG 2.5.3: назва містить видимий текст)", () => {
    const html = render([failed("1")]);
    expect(html).toMatch(/>Замінити<input/);
    expect(html).toContain('aria-label="Замінити файл: Розклад 1.xlsx"');
  });

  it("за готового ІНП веде посилання на /check по ручне додавання груп і занять", () => {
    const html = render([failed("1")], true);
    expect(plain(html)).toContain("Відсутні групи й заняття можна додати вручну");
    expect(html).toContain('href="/check"');
  });

  it("поки ІНП не опрацьовано, пояснює те саме без посилання", () => {
    const html = render([failed("1")], false);
    expect(plain(html)).toContain("Відсутні групи й заняття можна додати вручну");
    expect(html).toContain("коли ІНП буде опрацьовано");
    expect(html).not.toContain('href="/check"');
  });

  it("посилання на ручне додавання є лише біля FAILED", () => {
    const html = render([file({ id: "1" })]);
    expect(plain(html)).not.toContain("Відсутні групи й заняття можна додати вручну");
  });
});

describe("ScheduleUpload: пояснення про назву файлу", () => {
  it("показується, коли є файл без відомої назви (після перезавантаження)", () => {
    expect(render([file({ id: "1" })])).toContain(FILE_NAME_NOT_STORED_NOTE);
  });

  it("не показується, коли розкладів ще немає", () => {
    expect(render([])).not.toContain(FILE_NAME_NOT_STORED_NOTE);
  });
});

describe("ScheduleUpload: згорнутий перелік", () => {
  it("рахує сховані файли з помилкою й з попередженнями окремо", () => {
    // Перші два видно; серед схованих: 1 FAILED і 2 із попередженнями.
    const html = render([file({ id: "1" }), file({ id: "2" }), failed("3"), warned("4"), warned("5")]);
    expect(html).toContain("1 прихований файл не опрацьовано.");
    expect(html).toContain("2 приховані файли опрацьовано з попередженнями.");
  });

  it("не показує сповістки, коли сховані файли без помилок і попереджень", () => {
    const html = render([file({ id: "1" }), file({ id: "2" }), file({ id: "3" }), file({ id: "4" })]);
    expect(html).not.toContain("Розгорніть список");
  });

  it("не згортає перелік із трьох файлів", () => {
    const html = render([file({ id: "1" }), file({ id: "2" }), failed("3")]);
    expect(html).not.toContain("Переглянути всі файли");
    expect(html).not.toContain("Розгорніть список");
  });
});
