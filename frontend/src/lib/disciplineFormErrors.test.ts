import { describe, expect, it } from "vitest";
import { ApiError, type ErrorObject } from "../api";
import { splitDisciplineFormError } from "./disciplineFormErrors";

// Рев'ю PR #193: помилки поля «Назва» показуються біля поля, а решта (412 тощо) — загальним повідомленням.
type Code = ErrorObject["details"][number]["code"];
const detail = (path: string, code: Code, message: string) => ({ path, code, message });
const validation = (...details: ReturnType<typeof detail>[]) =>
  new ApiError("Перевірте дані.", 422, "VALIDATION_FAILED", details);

describe("splitDisciplineFormError", () => {
  it("без помилки — порожньо", () => {
    expect(splitDisciplineFormError(null)).toEqual({ nameMessages: [], general: null });
  });

  it("помилки /name (REQUIRED, OUT_OF_RANGE, INCONSISTENT_VALUE) показуються біля поля, а не загальним повідомленням", () => {
    const error = validation(
      detail("/name", "REQUIRED", "Вкажіть назву дисципліни."),
      detail("/name", "OUT_OF_RANGE", "Назва дисципліни — до 200 символів."),
    );
    const result = splitDisciplineFormError(error);
    expect(result.nameMessages).toEqual(["Вкажіть назву дисципліни.", "Назва дисципліни — до 200 символів."]);
    expect(result.general).toBeNull();
  });

  it("повторювані тексти показуються один раз", () => {
    const error = validation(detail("/name", "REQUIRED", "Вкажіть назву."), detail("/name", "REQUIRED", "Вкажіть назву."));
    expect(splitDisciplineFormError(error).nameMessages).toEqual(["Вкажіть назву."]);
  });

  it("помилка без деталей /name (412) — загальна, поле не підсвічується", () => {
    const error = new ApiError("Дані змінилися. Оновіть сторінку.", 412, "INPUT_REVISION_MISMATCH");
    const result = splitDisciplineFormError(error);
    expect(result.nameMessages).toEqual([]);
    expect(result.general).toBe(error);
  });

  it("змішана помилка: /name біля поля, решта (напр. /type) — загальна", () => {
    const error = validation(detail("/name", "REQUIRED", "Вкажіть назву."), detail("/type", "REQUIRED", "Вкажіть тип."));
    const result = splitDisciplineFormError(error);
    expect(result.nameMessages).toEqual(["Вкажіть назву."]);
    expect(result.general).not.toBeNull();
  });

  it("не-ApiError — загальна", () => {
    const error = new Error("boom");
    expect(splitDisciplineFormError(error).general).toBe(error);
  });
});
