import { describe, expect, it } from "vitest";
import { bottomBarView, filesNotProcessedLabel } from "./bottomBar";

// Нижня панель /check: підписи й підказки з серверних значень (`planListConfirmed`, `readiness`) і лічильників.
// «Повні дані N з M» — це повнота (`dataComplete`), а не покриття аналізу: покриття повідомляє лише відповідь
// `POST /input/confirm`, тому тут його немає (INV-01).

const base = { planListConfirmed: false, readiness: "PARTIAL", complete: 2, total: 7, failedFiles: 0 };

describe("filesNotProcessedLabel", () => {
  it.each([
    [0, null],
    [1, "1 файл не опрацьовано"],
    [2, "2 файли не опрацьовано"],
    [4, "4 файли не опрацьовано"],
    [5, "5 файлів не опрацьовано"],
    [11, "11 файлів не опрацьовано"],
    [21, "21 файл не опрацьовано"],
  ])("%i → %s", (count, label) => {
    expect(filesNotProcessedLabel(count)).toBe(label);
  });
});

describe("bottomBarView", () => {
  it("повнота дисциплін окремо від покриття: «Повні: N з M»", () => {
    expect(bottomBarView(base).completeness).toBe("Повні: 2 з 7");
  });

  it("дисциплін ще немає", () => {
    expect(bottomBarView({ ...base, total: 0, complete: 0, readiness: "EMPTY" }).completeness).toBe("Дисциплін ще немає");
  });

  it("підпис запуску: повний аналіз лише за повних даних, інакше частковий", () => {
    expect(bottomBarView({ ...base, readiness: "FULL", planListConfirmed: true }).runLabel).toBe("Запустити аналіз");
    expect(bottomBarView(base).runLabel).toBe("Запустити частковий аналіз");
  });

  it("перелік не підтверджено — підказка підтвердити його", () => {
    expect(bottomBarView(base).hint).toBe("Підтвердьте перелік дисциплін, щоб запустити аналіз.");
    expect(bottomBarView(base).confirmed).toBe(false);
  });

  it("перелік підтверджено, дані неповні — мітка «Часткові дані (N з M повні)» і застереження з великої літери", () => {
    const view = bottomBarView({ ...base, planListConfirmed: true });
    expect(view.confirmed).toBe(true);
    expect(view.partial).toBe(true);
    expect(view.completeness).toBe("Часткові дані (2 з 7 повні)");
    expect(view.hint).toBe("Аналіз буде частковим і стосуватиметься лише перевіреної частини.");
  });

  it("мітка часткових даних лише за підтвердженого переліку й наявних дисциплін", () => {
    expect(bottomBarView(base).partial).toBe(false);
    expect(bottomBarView({ ...base, planListConfirmed: true, readiness: "FULL" }).partial).toBe(false);
    expect(bottomBarView({ ...base, planListConfirmed: true, readiness: "EMPTY", total: 0, complete: 0 }).partial).toBe(false);
  });

  it("перелік підтверджено, дані повні — підказки немає", () => {
    expect(bottomBarView({ ...base, planListConfirmed: true, readiness: "FULL" }).hint).toBeNull();
  });

  it("неопрацьовані файли: підпис лише коли вони є", () => {
    expect(bottomBarView(base).filesLabel).toBeNull();
    expect(bottomBarView({ ...base, failedFiles: 1 }).filesLabel).toBe("1 файл не опрацьовано");
  });

  it("дисциплін ще немає (EMPTY): підпис без слова «частковий», бо часткового аналізу немає", () => {
    expect(bottomBarView({ ...base, readiness: "EMPTY", total: 0, complete: 0 }).runLabel).toBe("Запустити аналіз");
  });
});
