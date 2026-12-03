import { describe, expect, it } from "vitest";
import { groupConfirmErrorLabel } from "./labels";

// Рядок над помилкою індивідуального підтвердження: має називати групу й підходити і для підтвердження, і для скасування.
describe("groupConfirmErrorLabel", () => {
  it("називає групу й не вказує напрям зміни", () => {
    expect(groupConfirmErrorLabel("55")).toBe("Група 55: не вдалося змінити підтвердження.");
  });

  it("без назви групи не лишає порожнього місця", () => {
    expect(groupConfirmErrorLabel(undefined)).toBe("Не вдалося змінити підтвердження групи.");
  });
});
