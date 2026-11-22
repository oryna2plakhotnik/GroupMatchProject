import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO } from "../api";
import LessonForm from "./LessonForm";

// Рендер у рядок (середовище node, без jsdom): початковий стан форми для типу «Практичне».
// Інтерактивні сценарії (відкриття поля назви, додавання групи, клавіатура) перевіряються вручну.

function group(id: string, name: string): GroupDTO {
  return { id, name } as unknown as GroupDTO;
}

function render(groups: GroupDTO[]): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <LessonForm disciplineId="d1" groups={groups} revision={1} weekLimit={14} onChanged={() => {}} />
    </QueryClientProvider>,
  );
}

describe("LessonForm: рядок «Групи»", () => {
  it("без груп показує лише посилання «Додати групу», без тексту «Спочатку додайте групу»", () => {
    const html = render([]);
    expect(html).toContain("Додати групу");
    expect(html).not.toContain("Спочатку додайте групу");
    expect(html).not.toContain('type="checkbox"');
  });

  it("з групами показує чекбокс кожної групи й посилання «Додати групу» після них", () => {
    const html = render([group("g1", "1"), group("g2", "2")]);
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html.lastIndexOf('type="checkbox"')).toBeLessThan(html.indexOf("Додати групу"));
  });

  it("поле назви групи згорнуте, поки не натиснуто «Додати групу»", () => {
    const html = render([group("g1", "1")]);
    expect(html).not.toContain("Назва групи");
    expect(html).not.toContain("напр. 2");
  });
});

describe("LessonForm: поля часу й дня", () => {
  it("«День» — не нативний select", () => {
    const html = render([]);
    expect(html).not.toContain("<select");
    expect(html).toContain("Понеділок");
  });

  it("час у 24-годинному форматі: жодного type=\"time\", «Початок» і «Кінець» — текстові ГГ:ХХ", () => {
    const html = render([]);
    expect(html).not.toContain('type="time"');
    expect(html.match(/placeholder="ГГ:ХХ"/g)).toHaveLength(2);
    expect(html).toContain('value="08:30"');
    expect(html).toContain('value="09:50"');
  });
});
