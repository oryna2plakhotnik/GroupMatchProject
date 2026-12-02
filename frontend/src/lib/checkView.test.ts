import { describe, expect, it } from "vitest";
import { checkView } from "./checkView";

// Що показує /check за станом завантаження. Помилка фонового оновлення (наприклад, після невдалої зміни, коли
// мережа лежить) не підміняє сторінку помилкою, якщо дані вже є: інакше форми розмонтувалися б і чернетки зникли.

const base = { pending: false, hasData: true, hasError: false, inpReady: true, runnerBusy: false };

describe("checkView", () => {
  it("перше завантаження без даних — очікування", () => {
    expect(checkView({ ...base, pending: true, hasData: false })).toEqual({ kind: "loading", refreshError: false });
  });

  it("немає даних і є помилка — повноекранна помилка", () => {
    expect(checkView({ ...base, hasData: false, hasError: true })).toEqual({ kind: "error", refreshError: false });
  });

  it("дані є, помилки немає — сторінка", () => {
    expect(checkView(base)).toEqual({ kind: "page", refreshError: false });
  });

  it("дані є, а фонове оновлення впало — сторінка лишається, помилка показується банером", () => {
    expect(checkView({ ...base, hasError: true })).toEqual({ kind: "page", refreshError: true });
  });

  it("ІНП не опрацьовано — повернення на крок додавання даних", () => {
    expect(checkView({ ...base, inpReady: false })).toEqual({ kind: "redirect", refreshError: false });
  });

  it("під час аналізу — екран очікування", () => {
    expect(checkView({ ...base, runnerBusy: true })).toEqual({ kind: "waiting", refreshError: false });
  });

  it("повернення на крок 1 має пріоритет над очікуванням", () => {
    expect(checkView({ ...base, inpReady: false, runnerBusy: true }).kind).toBe("redirect");
  });
});
