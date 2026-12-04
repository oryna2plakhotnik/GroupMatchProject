import { describe, expect, it } from "vitest";
import { INP_ERROR_TEXTS, inpErrorMessage } from "./errorDetails";

// Картка ІНП: для структурованого коду FILE_PARSE_FAILED підпис про ІНП, а не про «таблицю» (серверний текст спільний
// для ІНП і розкладів і не розбирається; як DUPLICATE_FILE у uploadResults).

describe("inpErrorMessage", () => {
  it("FILE_PARSE_FAILED → «Структуру ІНП не розпізнано.»", () => {
    expect(inpErrorMessage("FILE_PARSE_FAILED", "Структуру таблиці не розпізнано.")).toBe("Структуру ІНП не розпізнано.");
    expect(INP_ERROR_TEXTS.FILE_PARSE_FAILED).toBe("Структуру ІНП не розпізнано.");
  });

  it("інші коди й невідомий код — текст сервера без змін", () => {
    expect(inpErrorMessage("PDF_TEXT_LAYER_MISSING", "У PDF немає текстового шару.")).toBe("У PDF немає текстового шару.");
    expect(inpErrorMessage(undefined, "Щось")).toBe("Щось");
  });
});
