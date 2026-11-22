import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Dropdown from "./Dropdown";

// Рендер у рядок (середовище node, без jsdom): перевіряється лише закритий стан поля.
// Вигляд збігається з полем «Початок» (TimeCombobox): біле поле зі стрілкою праворуч; список закритий.

const DAYS = [
  { value: "1", label: "Понеділок" },
  { value: "2", label: "Вівторок" },
  { value: "3", label: "Середа" },
];

function render(value: string): string {
  return renderToStaticMarkup(
    <Dropdown id="day" value={value} options={DAYS} onChange={() => {}} listLabel="День тижня" />,
  );
}

describe("Dropdown: закритий стан", () => {
  it("показує підпис вибраного значення, а не його код", () => {
    const html = render("2");
    expect(html).toContain("Вівторок");
    expect(html).not.toContain(">2<");
  });

  it("є комбобоксом із закритим списком", () => {
    const html = render("1");
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('id="day"');
  });

  it("не містить списку й нативного select", () => {
    const html = render("1");
    expect(html).not.toContain('role="listbox"');
    expect(html).not.toContain("<select");
    expect(html).not.toContain("Середа");
  });

  it("має стрілку праворуч, як поле «Початок»", () => {
    expect(render("1")).toContain("<svg");
  });
});
