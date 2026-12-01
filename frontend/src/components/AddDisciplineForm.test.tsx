import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AddDisciplineForm from "./AddDisciplineForm";

// Форма «Додати пропущену дисципліну ІНП» (2.5): лише відновлення пункту власного ІНП, з явним підтвердженням.
const render = (ui: ReactElement, client = new QueryClient()) =>
  renderToStaticMarkup(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

describe("AddDisciplineForm", () => {
  it("у згорнутому стані лише посилання, поля не показуються", () => {
    const html = render(<AddDisciplineForm revision={1} onChanged={() => {}} />);
    expect(html).toContain("Додати пропущену дисципліну ІНП");
    expect(html).not.toContain("Ця дисципліна є в моєму ІНП");
  });

  it("форма (defaultOpen) містить назву, тип і обов'язкове підтвердження", () => {
    const html = render(<AddDisciplineForm revision={1} onChanged={() => {}} defaultOpen />);
    expect(html).toContain("Назва дисципліни");
    expect(html).toContain("Тип дисципліни");
    expect(html).toContain("Ця дисципліна є в моєму ІНП");
    expect(html).toContain('type="checkbox"');
  });

  it("пояснює, що це не моделювання іншого переліку вибіркових", () => {
    const html = render(<AddDisciplineForm revision={1} onChanged={() => {}} defaultOpen />);
    expect(html).toContain("пропущен");
    expect(html).toContain("не змінює перелік вибіркових");
  });

  it("без підтвердження й назви кнопка додавання aria-disabled (не нативно disabled)", () => {
    const html = render(<AddDisciplineForm revision={1} onChanged={() => {}} defaultOpen />);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it("поле назви обмежене 200 символами (як backend) і не підсвічується без помилки", () => {
    const html = render(<AddDisciplineForm revision={1} onChanged={() => {}} defaultOpen />);
    expect(html).toContain('maxLength="200"');
    expect(html).not.toContain("aria-invalid=\"true\"");
  });
});
