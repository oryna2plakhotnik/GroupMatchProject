import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../api";
import CheckHeader from "./CheckHeader";

// Оголошення сторінки стоїть над індикатором етапів (рішення команди): збій видно раніше за решту вмісту.
const render = (error: unknown) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <CheckHeader refreshError={error} onRetry={() => {}} />
    </MemoryRouter>,
  );

describe("CheckHeader", () => {
  it("банер збою стоїть над індикатором етапів", () => {
    const html = render(new ApiError("Збій", 500));
    const banner = html.indexOf("Не вдалося оновити дані");
    const stepper = html.indexOf("Додавання даних");
    expect(banner).toBeGreaterThanOrEqual(0);
    expect(stepper).toBeGreaterThan(banner);
  });

  it("без збою показує лише індикатор етапів", () => {
    const html = render(undefined);
    expect(html).not.toContain("Не вдалося оновити дані");
    expect(html).toContain("Додавання даних");
  });
});
