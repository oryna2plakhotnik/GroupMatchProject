import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError, type ErrorObject } from "../api";
import ErrorNote from "./ErrorNote";

// Рендер у рядок (середовище node): як студент бачить відмови підтвердження (api.md §6, §12).

const render = (error: unknown) => renderToStaticMarkup(<ErrorNote error={error} />);

describe("ErrorNote", () => {
  it("без помилки нічого не показує", () => {
    expect(render(null)).toBe("");
  });

  it("409 GROUP_INCOMPLETE: показує повідомлення сервера як role=\"alert\"", () => {
    const html = render(new ApiError("У групі немає занять", 409, "GROUP_INCOMPLETE"));
    expect(html).toContain('role="alert"');
    expect(html).toContain("У групі немає занять");
  });

  it("422 INCONSISTENT_VALUE: деталі показуються списком без повторів за повідомленням", () => {
    const detail: ErrorObject["details"][number] = {
      path: "x",
      code: "INCONSISTENT_VALUE",
      message: "Підтвердьте семестр дисципліни",
    };
    const html = render(new ApiError("Некоректні дані", 422, "VALIDATION_FAILED", [detail, { ...detail, path: "y" }]));
    expect(html).toContain("Некоректні дані");
    expect(html.match(/Підтвердьте семестр дисципліни/g)).toHaveLength(1);
  });

  it("412 INPUT_REVISION_MISMATCH: підказує, що дані оновлено й дію треба повторити", () => {
    const html = render(new ApiError("Дані змінились", 412, "INPUT_REVISION_MISMATCH"));
    expect(html).toContain("Дані оновлено — перевірте їх і повторіть дію.");
  });

  it("не-ApiError: загальний текст без технічних подробиць", () => {
    const html = render(new TypeError("boom"));
    expect(html).toContain("Не вдалося виконати дію.");
    expect(html).not.toContain("boom");
  });
});
