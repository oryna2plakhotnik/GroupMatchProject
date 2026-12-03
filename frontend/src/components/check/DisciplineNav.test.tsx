import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DisciplineNav from "./DisciplineNav";

// PR-A: навігація між дисциплінами — знизу панелі деталей, помітна, з лічильником «Дисципліна N з M».
// Не sticky: глобальна нижня панель дій уже закріплена знизу, друга закріплена смуга перекривала б дані.

const nav = (position: number, total = 7) => ({
  previousId: position > 1 ? `d${position - 1}` : null,
  nextId: position < total ? `d${position + 1}` : null,
  position,
  total,
});
const render = (n: ReturnType<typeof nav> | null) => renderToStaticMarkup(<DisciplineNav nav={n} onSelect={() => {}} />);

describe("DisciplineNav", () => {
  it("показує «Попередня», «Наступна дисципліна» і лічильник у цьому порядку", () => {
    const html = render(nav(2));
    expect(html).toContain("Попередня");
    expect(html).toContain("Наступна дисципліна");
    expect(html).toContain("Дисципліна 2 з 7");
    expect(html.indexOf("Попередня")).toBeLessThan(html.indexOf("Дисципліна 2 з 7"));
    expect(html.indexOf("Дисципліна 2 з 7")).toBeLessThan(html.indexOf("Наступна дисципліна"));
  });

  it("це підписана навігація", () => {
    expect(render(nav(2))).toContain('aria-label="Навігація між дисциплінами"');
  });

  it("на першій дисципліні «Попередня» неактивна, «Наступна» доступна", () => {
    const html = render(nav(1));
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>[^]*?Попередня/);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(1);
  });

  it("на останній дисципліні неактивна лише «Наступна»", () => {
    const html = render(nav(7));
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-disabled="true"[^>]*>[^]*?Наступна дисципліна/);
    expect(html).toContain("Дисципліна 7 з 7");
  });

  it("єдина дисципліна: обидві кнопки неактивні", () => {
    expect(render(nav(1, 1)).match(/aria-disabled="true"/g)).toHaveLength(2);
  });

  it("без вибраної дисципліни нічого не показує", () => {
    expect(render(null)).toBe("");
  });

  // Рев'ю #209, п. 1: на 360 px дві кнопки з лічильником не вміщаються в один рядок.
  it("рядок переноситься, а лічильник ховається нижче sm (на мобільному він є в згорнутому переліку)", () => {
    const html = render(nav(2));
    expect(html).toMatch(/<nav[^>]*class="[^"]*\bflex-wrap\b/);
    expect(html).toMatch(/<span class="[^"]*\bhidden\b[^"]*\bsm:block\b[^"]*">Дисципліна 2 з 7/);
  });

  it("не закріплена окремо (sticky): глобальна нижня панель уже закріплена", () => {
    expect(render(nav(2))).not.toContain("sticky");
  });
});
