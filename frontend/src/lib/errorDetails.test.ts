import { describe, expect, it } from "vitest";
import { uniqueByMessage } from "./errorDetails";

// Backend повертає окрему помилку на кожне невалідне значення (наприклад, `/weeks/2`, `/weeks/3`, …
// з однаковим текстом «Тиждень має бути від 1 до 2.»): користувачу кожен текст показується один раз.

const detail = (path: string, message: string) => ({ path, code: "OUT_OF_RANGE", message });

describe("uniqueByMessage", () => {
  it("зводить однакові повідомлення до одного й зберігає порядок першої появи", () => {
    const items = [
      detail("/weeks/2", "Тиждень має бути від 1 до 2."),
      detail("/weeks/3", "Тиждень має бути від 1 до 2."),
      detail("/groupIds", "Вкажіть групу практичного заняття."),
      detail("/weeks/4", "Тиждень має бути від 1 до 2."),
    ];
    expect(uniqueByMessage(items).map((d) => d.message)).toEqual([
      "Тиждень має бути від 1 до 2.",
      "Вкажіть групу практичного заняття.",
    ]);
  });

  it("лишає перший запис із групи однакових (його path і code)", () => {
    const items = [detail("/weeks/2", "Однаково"), detail("/weeks/3", "Однаково")];
    expect(uniqueByMessage(items)).toEqual([detail("/weeks/2", "Однаково")]);
  });

  it("не чіпає різні повідомлення, навіть з однаковим path чи code", () => {
    const items = [detail("/weeks", "Вкажіть тижні."), detail("/weeks", "Тижні не повинні повторюватися.")];
    expect(uniqueByMessage(items)).toEqual(items);
  });

  it("порожній перелік дає порожній результат", () => {
    expect(uniqueByMessage([])).toEqual([]);
  });
});
