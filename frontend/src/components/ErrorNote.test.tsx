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

// /add: помилка завантаження чи заміни файлу — компактна, у стилі причини в рядку файлу (рамка токенів помилки, без заливки).
describe("ErrorNote compact", () => {
  const renderCompact = (error: unknown) => renderToStaticMarkup(<ErrorNote error={error} compact />);

  it("без помилки нічого не показує", () => {
    expect(renderCompact(null)).toBe("");
  });

  it("role=alert, текст помилки, рамка помилки без заливки", () => {
    const html = renderCompact(new ApiError("Структуру таблиці не розпізнано.", 422, "FILE_PARSE_FAILED"));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Структуру таблиці не розпізнано.");
    expect(html).toContain("border-err-bd");
    expect(html).toContain("text-err-fg");
    expect(html).not.toContain("bg-err-bg");
  });

  it("деталі лишаються списком без повторів", () => {
    const detail: ErrorObject["details"][number] = { path: "x", code: "INCONSISTENT_VALUE", message: "Деталь" };
    const html = renderCompact(new ApiError("Помилка", 422, "VALIDATION_FAILED", [detail, { ...detail, path: "y" }]));
    expect(html.match(/Деталь/g)).toHaveLength(1);
  });

  it("з префіксом: «Файл не змінено: …» (невдала заміна зберігає поточні дані)", () => {
    const html = renderToStaticMarkup(
      <ErrorNote compact prefix="Файл не змінено" error={new ApiError("Структуру таблиці не розпізнано.", 422, "FILE_PARSE_FAILED")} />,
    );
    expect(html).toContain("Файл не змінено: структуру таблиці не розпізнано");
    expect(html).not.toContain("Структуру таблиці не розпізнано.");
  });

  it("префікс лише для відмови сервера (є HTTP-статус): за мережевого збою чи невідомої помилки результат заміни невідомий", () => {
    const prefixed = (error: unknown) =>
      renderToStaticMarkup(<ErrorNote compact prefix="Файл не змінено" error={error} />);
    expect(prefixed(new ApiError("Відмова.", 422, "FILE_PARSE_FAILED"))).toContain("Файл не змінено: відмова");
    expect(prefixed(new ApiError("Сервер недоступний.", undefined, "NETWORK_ERROR"))).not.toContain("Файл не змінено");
    expect(prefixed(new Error("x"))).not.toContain("Файл не змінено");
    expect(prefixed(new Error("x"))).toContain("Не вдалося виконати дію.");
  });

  it("префікс лише для кодів, за яких api.md §PUT /files гарантує незмінність файлу; інші відмови подаються як є", () => {
    const prefixed = (status: number, code: string) =>
      renderToStaticMarkup(<ErrorNote compact prefix="Файл не змінено" error={new ApiError("Відмова.", status, code)} />);
    for (const [status, code] of [
      [413, "PAYLOAD_TOO_LARGE"],
      [415, "UNSUPPORTED_FILE_FORMAT"],
      [422, "PDF_TEXT_LAYER_MISSING"],
      [422, "FILE_PARSE_FAILED"],
      [422, "FILE_PERIOD_MISMATCH"],
      [422, "IMPORT_LIMIT_EXCEEDED"],
      [422, "VALIDATION_FAILED"],
      [409, "FILE_GENERATION_CONFLICT"],
      [409, "REPLACEMENT_CONFIRMATION_REQUIRED"],
    ] as const) {
      expect(prefixed(status, code), code).toContain("Файл не змінено: відмова");
    }
    for (const [status, code] of [
      [500, "INTERNAL_ERROR"],
      [503, "DB_UNAVAILABLE"],
      [404, "SESSION_NOT_FOUND"],
      [401, "SESSION_REQUIRED"],
    ] as const) {
      const html = prefixed(status, code);
      expect(html, code).not.toContain("Файл не змінено");
      expect(html, code).toContain("Відмова.");
    }
  });

  it("texts: підпис за кодом помилки замінює серверний текст; інші коди без змін", () => {
    const texts = { FILE_PARSE_FAILED: "Структуру ІНП не розпізнано." };
    const html = renderToStaticMarkup(
      <ErrorNote compact prefix="Файл не змінено" texts={texts} error={new ApiError("Структуру таблиці не розпізнано.", 422, "FILE_PARSE_FAILED")} />,
    );
    expect(html).toContain("Файл не змінено: структуру ІНП не розпізнано");
    expect(html).not.toContain("таблиці");
    const other = renderToStaticMarkup(<ErrorNote compact texts={texts} error={new ApiError("Інше.", 422, "OTHER")} />);
    expect(other).toContain("Інше.");
  });
});
