import { describe, expect, it, vi } from "vitest";
import type { AnalysisDTO } from "../api";
import { compatible, INPUT_REVISION } from "../dev/fixtures/analysis";
import { exportBlockedMessage, REPORT_CHANGED_MESSAGE, saveReport, type SaveReportDeps } from "./reportFlow";

// PR2: завантаження звіту з /result. Логіку з `ReportPage.save` винесено в чисту функцію з DI, щоб перевіряти її без
// браузера: свіжий `GET /analysis`, збіг із показаним результатом, умови експорту (`api.md` §12, §14; `epics/06` §6.4).

const NOW = new Date(2026, 10, 30, 12, 0);

function setup(overrides: Partial<SaveReportDeps> = {}) {
  // Типи залежностей задано явно: без них `mock.calls` має порожній кортеж і `tsc` не пропускає звернення до аргументів.
  const buildHtml = vi.fn<SaveReportDeps["buildHtml"]>(async () => "<html>звіт</html>");
  const download = vi.fn<SaveReportDeps["download"]>();
  const refetch = vi.fn<SaveReportDeps["refetch"]>(async (): Promise<AnalysisDTO | null> => ({ ...compatible }));
  const deps: SaveReportDeps = {
    shown: compatible,
    revision: INPUT_REVISION,
    week: 3,
    refetch,
    buildHtml,
    download,
    now: () => NOW,
    ...overrides,
  };
  return { deps, buildHtml, download, refetch };
}

describe("saveReport: успіх", () => {
  it("будує звіт зі свіжого результату, завантажує файл і повідомляє про успіх", async () => {
    const { deps, buildHtml, download, refetch } = setup();
    const note = await saveReport(deps);
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(buildHtml).toHaveBeenCalledWith(expect.objectContaining({ id: compatible.id }), { week: 3, generatedAt: NOW });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith("<html>звіт</html>", "groupmatch-zvit-autumn-2026-11-30.html");
    expect(note).toEqual({ tone: "ok", text: "Звіт збережено. Файл відкривається без інтернету й без входу в сервіс." });
  });

  it("звіт будується з отриманого свіжого DTO, а не з показаного", async () => {
    const fresh = { ...compatible };
    const { deps, buildHtml } = setup({ refetch: vi.fn(async () => fresh) });
    await saveReport(deps);
    expect(buildHtml.mock.calls[0][0]).toBe(fresh);
  });
});

describe("saveReport: тиждень календаря звіту", () => {
  it("обмежується кількістю тижнів результату й не менший за 1", async () => {
    const weekCount = compatible.details?.period.effectiveWeekCount ?? 1;
    for (const [asked, expected] of [
      [99, weekCount],
      [0, 1],
      [-5, 1],
      [Number.NaN, 1],
      [2.9, 2],
    ] as const) {
      const { deps, buildHtml } = setup({ week: asked });
      await saveReport(deps);
      expect(buildHtml.mock.calls[0][1]).toEqual({ week: expected, generatedAt: NOW });
    }
  });
});

describe("saveReport: файл не формується", () => {
  it("результат оновився (інший calculatedAt) — попередження й жодного файла", async () => {
    const { deps, buildHtml, download } = setup({
      refetch: vi.fn(async () => ({ ...compatible, calculatedAt: "2030-01-01T00:00:00.000Z" })),
    });
    const note = await saveReport(deps);
    expect(note).toEqual({ tone: "warn", text: REPORT_CHANGED_MESSAGE });
    expect(buildHtml).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("інший запис результату (id) — те саме попередження", async () => {
    const { deps, download } = setup({ refetch: vi.fn(async () => ({ ...compatible, id: "інший" })) });
    expect(await saveReport(deps)).toEqual({ tone: "warn", text: REPORT_CHANGED_MESSAGE });
    expect(download).not.toHaveBeenCalled();
  });

  it("свіжого результату немає — причина експорту, а не «результат оновився»", async () => {
    const { deps, download } = setup({ refetch: vi.fn(async () => null) });
    expect(await saveReport(deps)).toEqual({ tone: "warn", text: exportBlockedMessage("NO_RESULT") });
    expect(download).not.toHaveBeenCalled();
  });

  it("дані змінено після показу (інша редакція) — просить запустити аналіз ще раз", async () => {
    const { deps, buildHtml, download } = setup({ revision: INPUT_REVISION + 1 });
    expect(await saveReport(deps)).toEqual({ tone: "warn", text: "Дані змінено — запустіть аналіз ще раз" });
    expect(buildHtml).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });
});

describe("saveReport: помилки", () => {
  it("помилка збірки звіту — повідомлення про помилку, файл не завантажується", async () => {
    const { deps, download } = setup({
      buildHtml: vi.fn(async () => {
        throw new Error("збій");
      }),
    });
    expect(await saveReport(deps)).toEqual({ tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." });
    expect(download).not.toHaveBeenCalled();
  });

  it("помилка повторного GET /analysis — повідомлення про помилку, файл не завантажується", async () => {
    const { deps, buildHtml, download } = setup({
      refetch: vi.fn(async () => {
        throw new Error("мережа");
      }),
    });
    expect(await saveReport(deps)).toEqual({ tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." });
    expect(buildHtml).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("помилка завантаження файла — повідомлення про помилку, а не успіх", async () => {
    const { deps } = setup({
      download: vi.fn(() => {
        throw new Error("download");
      }),
    });
    expect((await saveReport(deps)).tone).toBe("err");
  });
});
