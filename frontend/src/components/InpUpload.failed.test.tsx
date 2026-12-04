import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import InpUpload from "./InpUpload";
import inpSource from "./InpUpload.tsx?raw";
import scheduleSource from "./ScheduleUpload.tsx?raw";

// /add: неопрацьований ІНП виглядає так само, як неопрацьований розклад: кнопка завантаження лишається над рядком
// файлу, помилка — компактна причина в рамці токенів помилки (без великого блоку «Причина»).

const render = (file: FileDTO | undefined) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <InpUpload file={file} revision={1} onChanged={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const base: FileDTO = {
  id: "1",
  filename: "main.pdf",
  sourceType: "INP",
  format: "PDF",
  generation: 1,
  status: "PROCESSED",
  periodConfirmed: true,
  warnings: [],
  error: null,
};
const failed: FileDTO = {
  ...base,
  status: "FAILED",
  error: { code: "FILE_PARSE_FAILED", message: "Структуру таблиці не розпізнано.", details: [] },
};

describe("InpUpload: FAILED-ІНП — той самий вигляд, що й FAILED-розклад", () => {
  const html = render(failed);

  it("кнопка «Завантажити ІНП» лишається, над рядком файлу", () => {
    expect(plain(html)).toContain("Завантажити ІНП");
    expect(html.indexOf("Завантажити ІНП")).toBeLessThan(html.indexOf("main.pdf"));
  });

  it("у рядку файлу лишається «Замінити» з доступною назвою про ІНП", () => {
    expect(html).toMatch(/>Замінити<span[^>]*sr-only[^>]*> файл ІНП/);
  });

  it("причина — компактно, в рамці помилки, без великого блоку «Причина»", () => {
    expect(plain(html)).not.toContain("Причина");
    expect(html).toMatch(/<p[^>]*border-err-bd[^>]*>\s*Структуру ІНП не розпізнано\./);
  });

  it("рядок файлу з тоном помилки (іконка й текст токенами помилки), як у розкладів", () => {
    expect(html).toMatch(/<svg[^>]*text-err-fg/);
  });
});

describe("InpUpload: інші стани без змін", () => {
  it("опрацьований ІНП: кнопки «Завантажити ІНП» немає, є «Замінити» і застереження про наслідки", () => {
    const html = render(base);
    expect(plain(html)).not.toContain("Завантажити ІНП");
    expect(plain(html)).toContain("Замінити");
    expect(plain(html)).toContain("скине підтвердження");
  });

  it("ІНП не додано: кнопка «Завантажити ІНП», рядка файлу немає", () => {
    const html = render(undefined);
    expect(plain(html)).toContain("Завантажити ІНП");
    expect(html).not.toContain("main.pdf");
  });
});

describe("помилки завантаження й заміни на /add — компактні в обох картках", () => {
  it("InpUpload і ScheduleUpload (завантаження та заміна) показують їх через ErrorNote compact", () => {
    expect(inpSource).toMatch(/<ErrorNote\s+compact/);
    expect(scheduleSource.match(/<ErrorNote\s+compact/g) ?? []).toHaveLength(2);
  });

  it("для ІНП код FILE_PARSE_FAILED показується як «Структуру ІНП не розпізнано» (не «таблиці»), текст сервера не розбирається", () => {
    expect(plain(render(failed))).not.toContain("таблиці");
    expect(inpSource).toMatch(/inpErrorMessage/);
    expect(inpSource).toMatch(/<ErrorNote[^>]*texts=\{INP_ERROR_TEXTS\}/);
  });

  it("помилка заміни — з префіксом «Файл не змінено», помилка першого завантаження — без нього", () => {
    expect(inpSource).toMatch(/<ErrorNote\s+compact\s+prefix=\{?"Файл не змінено"\}?[^>]*replace\.error/);
    expect(scheduleSource).toMatch(/<ErrorNote[^>]*prefix=\{?"Файл не змінено"\}?[^>]*replace\.error/);
    expect(scheduleSource).not.toMatch(/<ErrorNote[^>]*prefix[^>]*upload\.error/);
  });
});
