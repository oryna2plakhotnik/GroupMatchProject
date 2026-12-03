import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../api";
import RefreshErrorBanner from "./RefreshErrorBanner";

// Один блок замість вкладених: заголовок, причина й кнопка повтору разом. Закриття вручну немає (зникає після успішного оновлення).
const render = (error: unknown) => renderToStaticMarkup(<RefreshErrorBanner error={error} onRetry={() => {}} />);

describe("RefreshErrorBanner", () => {
  it("показує заголовок один раз, причину з сервера й кнопку повтору", () => {
    const html = render(new ApiError("Сервер недоступний. Перевірте з'єднання.", 503));
    expect(html.match(/Не вдалося оновити дані/g)).toHaveLength(1);
    expect(html).toContain("Сервер недоступний.");
    expect(html).toContain("Спробувати ще раз");
    expect(html).toContain("Показано останній відомий стан");
  });

  it("анонсується екранним зчитувачем один раз: одна роль alert, без вкладеного", () => {
    const html = render(new ApiError("Збій", 500));
    expect(html.match(/role="alert"/g)).toHaveLength(1);
  });

  it("показує деталі помилки без повторів і підказку про оновлені дані", () => {
    const error = new ApiError("Не вдалося", 412, "INPUT_REVISION_MISMATCH", [
      { message: "Перша деталь" },
      { message: "Перша деталь" },
      { message: "Друга деталь" },
    ] as never);
    const html = render(error);
    expect(html.match(/Перша деталь/g)).toHaveLength(1);
    expect(html).toContain("Друга деталь");
    expect(html).toContain("Дані оновлено — перевірте їх і повторіть дію");
  });

  it("для помилки без тексту з сервера дає загальну причину", () => {
    expect(render(new Error("boom"))).toContain("Не вдалося виконати дію.");
  });

  it("не має кнопки закриття", () => {
    expect(render(new ApiError("Збій", 500))).not.toContain("Закрити");
  });
});
