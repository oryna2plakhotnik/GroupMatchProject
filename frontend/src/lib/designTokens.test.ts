import { describe, expect, it } from "vitest";

// PR3: рестайлінг «Refined Midnight & Mint» (handoff FINAL v2, groupmatch_design_system.md).
// Тести перевіряють токени, контраст (WCAG AA 4.5:1 для тексту, 3:1 для меж), шрифти
// та відсутність заборонених прийомів (довільні кольори, opacity для disabled, blur, тіні, градієнти).

type Rgb = [number, number, number];
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

type Palette = Record<string, string | Record<string, string>>;
interface TwConfig {
  theme: {
    extend: {
      colors: Palette;
      fontFamily: Record<string, string[]>;
      borderRadius: Record<string, string | undefined>;
      fontSize: Record<string, [string, { lineHeight: string }]>;
    };
  };
}

// Шлях у змінній: TypeScript не вимагає декларацій для .js, а Vite не намагається статично розв'язати імпорт.
const configPath = "../../tailwind.config.js";
const { default: config } = (await import(/* @vite-ignore */ configPath)) as { default: TwConfig };
const colors = config.theme.extend.colors;
const flat = (name: string) => colors[name] as string;
const role = (name: string) => colors[name] as { bg: string; bd: string; fg: string };

// Vitest віддає порожній рядок для `.css`, навіть із `?raw` (скан був би порожнім), тож index.css читаємо напряму.
const fsModule = "node:fs";
const fs = (await import(/* @vite-ignore */ fsModule)) as { readFileSync(p: URL, enc: string): string };
const stripComments = (text: string) =>
  text
    .split("/*")
    .map((part, n) => (n === 0 ? part : part.slice(part.indexOf("*/") + 2)))
    .join("");
const cssText = fs.readFileSync(new URL("../index.css", import.meta.url), "utf-8");

const rawSources = import.meta.glob(["../**/*.{ts,tsx}", "../../index.html"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const sources: Record<string, string> = { ...rawSources, "../index.css": stripComments(cssText) };
const productionSources = Object.entries(sources).filter(
  ([path]) => !/\.test\.tsx?$/.test(path) && !path.includes("/report/") && !path.includes("/dev/"),
);
const src = (suffix: string) => {
  const hit = Object.entries(sources).find(([p]) => p.endsWith(suffix));
  if (!hit) throw new Error(`Немає файла ${suffix}`);
  return hit[1];
};

describe("токени дизайн-системи (HEX з handoff)", () => {
  const handoff: Record<string, string> = {
    surface: "#031120",
    "surface-container-low": "#071628",
    "surface-container": "#0C1E33",
    "surface-container-high": "#122740",
    "surface-selected": "#213454",
    "on-surface": "#D3E4FE",
    "on-surface-selected": "#E6F0FF",
    "on-surface-variant": "#A3B4D0",
    "border-subtle": "#283A56",
    "border-strong": "#4A5E82",
    outline: "#6D7C99",
    primary: "#4A5AB5",
    "primary-hover": "#5566C4",
    "on-primary": "#FFFFFF",
    accent: "#BAC3FF",
    "on-accent": "#071628",
  };
  it.each(Object.entries(handoff))("%s = %s", (name, hex) => {
    expect(flat(name)).toBe(hex);
  });

  it("семантичні пари фон/текст збігаються з handoff", () => {
    expect([role("ok").bg, role("ok").fg]).toEqual(["#093025", "#6EE7B7"]);
    expect([role("warn").bg, role("warn").fg]).toEqual(["#2E2414", "#F0D59C"]);
    expect([role("err").bg, role("err").fg]).toEqual(["#381418", "#F7ABA3"]);
    expect([role("info").bg, role("info").fg]).toEqual(["#18284A", "#B9C8FF"]);
    expect([role("neu").bg, role("neu").fg]).toEqual(["#17263B", "#C5C5D6"]);
  });

  it("наявні імена токенів зберігаються й вказують на нову палітру", () => {
    expect(flat("page")).toBe(flat("surface"));
    expect(flat("card")).toBe(flat("surface-container-low"));
    expect(flat("soft")).toBe(flat("surface-container"));
    expect(flat("sel")).toBe(flat("surface-selected"));
    expect(flat("ink")).toBe(flat("on-surface"));
    expect(flat("muted")).toBe(flat("on-surface-variant"));
    expect(flat("line")).toBe(flat("border-subtle"));
    expect(flat("brand")).toBe(flat("accent"));
  });

  it("man лишається #56428A як окремий семантичний токен", () => {
    expect(role("man").bg).toBe("#56428A");
    expect(role("man").bd).toMatch(/^#[0-9A-F]{6}$/i);
    expect(role("man").fg).toMatch(/^#[0-9A-F]{6}$/i);
  });
});

describe("контраст", () => {
  const page = () => flat("surface");
  const surfaces = () => [flat("surface"), flat("surface-container-low"), flat("surface-container")];

  it("основний і вторинний текст ≥ 4.5:1 на всіх поверхнях", () => {
    for (const s of [...surfaces(), flat("surface-container-high"), flat("surface-selected")]) {
      expect(contrast(flat("on-surface"), s), `on-surface на ${s}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(flat("on-surface-variant"), s), `on-surface-variant на ${s}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(flat("on-surface-selected"), flat("surface-selected"))).toBeGreaterThanOrEqual(4.5);
  });

  it("текст на primary, primary-hover і accent ≥ 4.5:1", () => {
    expect(contrast(flat("on-primary"), flat("primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(flat("on-primary"), flat("primary-hover"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(flat("on-accent"), flat("accent"))).toBeGreaterThanOrEqual(4.5);
    for (const s of surfaces()) expect(contrast(flat("accent"), s)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["ok", "warn", "err", "info", "man", "neu"])("роль %s: текст ≥ 4.5:1, межа ≥ 3:1 і приглушена", (name) => {
    const r = role(name);
    expect(contrast(r.fg, r.bg), "fg на bg").toBeGreaterThanOrEqual(4.5);
    for (const s of surfaces()) {
      expect(contrast(r.bd, s), `bd на ${s}`).toBeGreaterThanOrEqual(3);
    }
    // «Не надто яскрава»: межа темніша за текст тієї ж ролі.
    expect(contrast(r.bd, page())).toBeLessThan(contrast(r.fg, page()));
  });

  it("межі полів форм і чекбоксів (line-strong) ≥ 3:1 на поверхнях (WCAG 1.4.11)", () => {
    for (const s of surfaces()) expect(contrast(flat("line-strong"), s), s).toBeGreaterThanOrEqual(3);
  });

  it("межа помилкового поля err-line ≥ 3:1", () => {
    for (const s of surfaces()) expect(contrast((colors.err as Record<string, string>).line, s)).toBeGreaterThanOrEqual(3);
  });

  // Рев'ю #212, п. 1: `outline` (4.0:1 на soft) — колір меж, а не тексту; `placeholder:text-outline` був нижчий за 4.5:1.
  it("колір `outline` не використовується для тексту (лише для меж), placeholder — text-muted", () => {
    const offenders = productionSources.filter(([, text]) => /\btext-outline\b/.test(text)).map(([path]) => path);
    expect(offenders).toEqual([]);
    expect(src("/ui/Field.tsx")).toContain("placeholder:text-muted");
    expect(contrast(flat("muted"), flat("soft"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("типографіка й радіуси", () => {
  it("Inter — основний шрифт, JetBrains Mono — моноширинний", () => {
    const ff = config.theme.extend.fontFamily;
    expect(ff.sans[0]).toBe("Inter");
    // Tailwind вимагає лапок навколо назв із пробілом.
    expect(ff.mono[0].replace(/"/g, "")).toBe("JetBrains Mono");
  });

  it("шкала розмірів за handoff", () => {
    const fs2 = config.theme.extend.fontSize;
    expect(fs2["headline-lg"][0]).toBe("24px");
    expect(fs2["headline-lg"][1].lineHeight).toBe("32px");
    expect(fs2["body-md"][0]).toBe("14px");
    expect(fs2["body-sm"][0]).toBe("13px");
    expect(fs2["mono-sm"][0]).toBe("12px");
    expect(fs2.h1[0]).toBe("24px");
    expect(fs2.body[0]).toBe("14px");
    expect(fs2.small[0]).toBe("13px");
  });

  // Рев'ю #212, п. 2: перевизначення `DEFAULT`/`md`/`sm` змінило радіуси в календарі та інших місцях, яких PR не мав чіпати.
  // Радіуси 8/12 з handoff — окремі токени `rounded-ctl` і `rounded-card`; стандартні Tailwind-радіуси не чіпаємо.
  it("радіуси handoff — окремі токени ctl 8px і card 12px; DEFAULT, sm, md не перевизначені", () => {
    const r = config.theme.extend.borderRadius;
    expect(r.ctl).toBe("8px");
    expect(r.card).toBe("12px");
    expect(r.DEFAULT).toBeUndefined();
    expect(r.sm).toBeUndefined();
    expect(r.md).toBeUndefined();
  });

  it("шрифти підключено локально через Fontsource (без CDN)", () => {
    const main = src("/main.tsx");
    expect(main).toMatch(/@fontsource\/inter\/(cyrillic-)?(400|500|600)\.css/);
    expect(main).toMatch(/@fontsource\/jetbrains-mono\/(cyrillic-)?500\.css/);
    expect(src("/index.html")).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
  });

  it("цифри часу й лічильників вирівняні (tabular-nums на body)", () => {
    expect(src("/index.html")).toContain("tabular-nums");
  });
});

describe("заборонені прийоми", () => {
  const scan = (re: RegExp) => productionSources.filter(([, text]) => re.test(text)).map(([path]) => path);

  it("немає довільних кольорів у production-коді (крім report/ і dev/): HEX у класах, rgb()/hsl(), black/white", () => {
    expect(scan(/#[0-9a-fA-F]{6}\b/)).toEqual([]);
    expect(scan(/\[#[0-9a-fA-F]{3,8}\]/)).toEqual([]);
    expect(scan(/\b(rgba?|hsla?)\(/)).toEqual([]);
    expect(scan(/\b(bg|text|border|ring|outline|fill|stroke|divide)-(black|white)\b/)).toEqual([]);
  });

  it("disabled/busy-стани без opacity (включно з index.css)", () => {
    expect(scan(/disabled:opacity-|opacity-50|opacity-60|:disabled[^}]*opacity/)).toEqual([]);
    expect(src("/index.css")).not.toContain("opacity");
  });

  it("немає blur, тіней і градієнтів", () => {
    expect(scan(/backdrop-blur|shadow-(sm|md|lg|xl|2xl)|\bshadow\b|bg-gradient|linear-gradient/)).toEqual([]);
  });

  it("data-URI галочки чекбокса використовує on-primary #FFFFFF", () => {
    const css = src("/index.css");
    expect(css).not.toContain("%23F2F4FF");
    expect(css).toContain("%23FFFFFF");
  });

  // Рев'ю #212, п. 3: без opacity вимкнений вибраний чекбокс мав вигляд увімкненого (`:checked` стоїть після `:disabled`).
  it("вимкнений вибраний .gm-choice має власне правило після :checked", () => {
    const css = src("/index.css");
    const disabledChecked = css.indexOf(".gm-choice:checked:disabled");
    expect(disabledChecked, "правило .gm-choice:checked:disabled").toBeGreaterThan(-1);
    expect(disabledChecked).toBeGreaterThan(css.indexOf(".gm-choice:checked {"));
  });

  // Рев'ю #212, п. 6: у ConfirmDialog межа border-line (1.6:1) зливається зі скрімом; Modal уже має line-strong.
  it("діалоги: суцільна підкладка bg-page/80 без blur і межа line-strong в обох", () => {
    for (const file of ["/ui/ConfirmDialog.tsx", "/ui/Modal.tsx"]) {
      const text = src(file);
      expect(text, file).toContain("backdrop:bg-page/80");
      expect(text, file).toContain("border-line-strong");
      expect(text, file).not.toContain("black/60");
    }
  });
});
