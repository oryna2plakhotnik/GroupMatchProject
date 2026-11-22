import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ListboxPopup from "./ListboxPopup";

// Спільний список пунктів для «Початок» (TimeCombobox) і «День» (Dropdown): вигляд задається в одному місці.

const OPTIONS = [
  { value: "1", label: "Понеділок" },
  { value: "2", label: "Вівторок" },
  { value: "3", label: "Середа" },
];

function render(props: { selected: string; active: number; tabular?: boolean }): string {
  return renderToStaticMarkup(
    <ListboxPopup
      id="list"
      label="День тижня"
      options={OPTIONS}
      optionId={(i) => `opt-${i}`}
      onPick={() => {}}
      {...props}
    />,
  );
}

/** Класи кожного пункту як набір токенів. */
function optionClasses(html: string): string[][] {
  return [...html.matchAll(/<li[^>]*class="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
}

describe("ListboxPopup", () => {
  it("є listbox з підписом, а пункти мають ролі, id й підписи", () => {
    const html = render({ selected: "1", active: 0 });
    expect(html).toContain('role="listbox"');
    expect(html).toContain('aria-label="День тижня"');
    expect(html.match(/role="option"/g)).toHaveLength(3);
    expect(html).toContain('id="opt-1"');
    expect(html).toContain("Вівторок");
  });

  it("лише вибраний пункт має aria-selected і виділений шрифт", () => {
    const html = render({ selected: "2", active: 0 });
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    const [first, second, third] = optionClasses(html);
    expect(second).toContain("font-semibold");
    expect(first).not.toContain("font-semibold");
    expect(third).not.toContain("font-semibold");
  });

  it("лише підсвічений пункт має фон без hover", () => {
    const [first, second, third] = optionClasses(render({ selected: "1", active: 1 }));
    expect(second).toContain("bg-info-bg");
    expect(first).not.toContain("bg-info-bg");
    expect(third).not.toContain("bg-info-bg");
  });

  it("tabular-nums лише для часових значень", () => {
    expect(render({ selected: "1", active: 0, tabular: true })).toContain("tabular-nums");
    expect(render({ selected: "1", active: 0 })).not.toContain("tabular-nums");
  });
});
