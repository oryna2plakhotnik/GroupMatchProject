import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../../api";
import { bottomBarView } from "../../lib/bottomBar";
import CheckBottomBar from "./CheckBottomBar";
import UnprocessedFilesDialog from "./UnprocessedFilesDialog";

// Нижня панель з основними діями й діалог неопрацьованих файлів розкладів. Назви файлів студента не показуються
// (вони можуть містити ПІБ): лише нейтральне «Розклад N.xlsx» від сервера. Видалення файлу не підтримується.

const noop = () => {};
const view = (over: Partial<Parameters<typeof bottomBarView>[0]> = {}) =>
  bottomBarView({ planListConfirmed: false, readiness: "PARTIAL", complete: 2, total: 7, failedFiles: 0, ...over });

const renderBar = (v = view()) =>
  renderToStaticMarkup(
    <CheckBottomBar view={v} onOpenFiles={noop} leading={<a href="/add">Додати дані</a>} actions={<button type="button">Запустити</button>} />,
  );

describe("CheckBottomBar", () => {
  it("ліва дія, підсумок повноти й основні дії", () => {
    const html = renderBar();
    expect(html).toContain("Додати дані");
    expect(html).toContain("Повні: 2 з 7");
    expect(html).toContain(">Запустити<");
  });

  it("підказка під рукою, коли перелік не підтверджено", () => {
    expect(renderBar()).toContain("Підтвердьте перелік дисциплін, щоб запустити аналіз.");
  });

  it("підтверджений перелік із неповними даними: мітка «Часткові дані (2 з 7 повні)» і застереження, без «Дані неповні:»", () => {
    const html = renderBar(view({ planListConfirmed: true }));
    expect(html).toContain("Часткові дані (2 з 7 повні)");
    expect(html).toContain("Аналіз буде частковим і стосуватиметься лише перевіреної частини.");
    expect(html).not.toContain("Повні: 2 з 7");
    expect(html).not.toContain("Дані неповні:");
  });

  it("без неопрацьованих файлів індикатора файлів немає", () => {
    expect(renderBar()).not.toContain("не опрацьовано");
  });

  it("неопрацьовані файли: індикатор-кнопка відкриває діалог", () => {
    const html = renderBar(view({ failedFiles: 1 }));
    expect(html).toContain("1 файл не опрацьовано");
    expect(html).toContain('aria-haspopup="dialog"');
  });

  it("закріплена знизу область з доступною назвою", () => {
    expect(renderBar()).toContain('aria-label="Основні дії"');
  });
});

describe("UnprocessedFilesDialog", () => {
  const failed = [
    {
      id: "f2",
      filename: "Розклад 2.xlsx",
      sourceType: "SCHEDULE",
      format: "XLSX",
      generation: 1,
      status: "FAILED",
      periodConfirmed: false,
      warnings: [],
      error: { code: "FILE_PERIOD_MISMATCH", message: "Семестр розкладу не збігається із семестром поточної сесії." },
    },
  ] as unknown as FileDTO[];
  const render = (open: boolean, files = failed) =>
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <UnprocessedFilesDialog open={open} files={files} revision={1} onClose={noop} onChanged={noop} />
      </QueryClientProvider>,
    );

  it("заголовок із кількістю, нейтральна назва файлу й повідомлення сервера", () => {
    const html = render(true);
    expect(html).toContain("Неопрацьовані файли розкладів (1)");
    expect(html).toContain("Розклад 2.xlsx");
    expect(html).toContain("Семестр розкладу не збігається із семестром поточної сесії.");
    expect(html).toContain("Не опрацьовано");
  });

  it("є заміна файлу, а видалення зі списку немає (його не підтримує контракт)", () => {
    const html = render(true);
    expect(html).toContain("Замінити файл");
    expect(html).not.toContain("Видалити зі списку");
    expect(html).not.toContain("Видалити файл");
  });

  it("пояснює альтернативу: додати групи вручну", () => {
    expect(render(true)).toContain("додати потрібні групи вручну");
  });

  it("є кнопка повернення до перевірки", () => {
    expect(render(true)).toContain("Повернутися до перевірки");
  });

  it("закрите вікно вмісту не показує", () => {
    expect(render(false)).not.toContain("Розклад 2.xlsx");
  });
});
