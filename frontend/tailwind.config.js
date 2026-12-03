// Дизайн-токени GroupMatch: темна тема, плоский мінімалізм без тіней і градієнтів.
// Джерело — handoff FINAL v2 і дизайн-система Stitch; кожна семантична роль має три значення: фон, межа, текст.
const role = (bg, bd, fg) => ({ bg, bd, fg });

const surface = "#031120";
const surfaceLow = "#071628";
const surfaceContainer = "#0C1E33";
const surfaceHigh = "#122740";
const surfaceSelected = "#213454";
const onSurface = "#D3E4FE";
const onSurfaceVariant = "#A3B4D0";
const borderSubtle = "#283A56";
const outline = "#6D7C99";
const accent = "#BAC3FF";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Refined Midnight & Mint (docs: handoff FINAL v2). Імена зі шкали Material — джерело значень;
        // давніші імена (page, card, soft, ink…) лишаються як синоніми, щоб не переписувати розмітку.
        surface,
        "surface-container-low": surfaceLow,
        "surface-container": surfaceContainer,
        "surface-container-high": surfaceHigh,
        "surface-selected": surfaceSelected,
        "on-surface": onSurface,
        "on-surface-selected": "#E6F0FF",
        "on-surface-variant": onSurfaceVariant,
        "border-subtle": borderSubtle,
        // Підсилена межа модалок і hover вторинних кнопок. Лише 2.9:1 на фоні сторінки, тож межі полів форм
        // (потрібно ≥3:1, WCAG 1.4.11) беруть `line-strong` = `outline`.
        "border-strong": "#4A5E82",
        outline,
        ink: onSurface,
        muted: onSurfaceVariant,
        line: borderSubtle,
        "line-strong": outline,
        page: surface,
        card: surfaceLow,
        soft: surfaceContainer,
        "soft-hover": surfaceHigh,
        sel: surfaceSelected,
        "sel-hover": "#2C426B",
        navy: surfaceLow,
        footer: surfaceLow,
        "footer-fg": onSurfaceVariant,
        // Лавандовий акцент для тексту, посилань, іконок і фокусу; заливка головних дій — primary.
        accent,
        brand: accent,
        "on-accent": "#071628",
        primary: "#4A5AB5",
        "primary-hover": "#5566C4",
        "on-primary": "#FFFFFF",
        halo: "#7F8BD6",
        // Фон, приглушена межа (≥3:1 на поверхнях), текст (≥4.5:1 на фоні ролі).
        ok: role("#093025", "#2E8466", "#6EE7B7"),
        warn: role("#2E2414", "#8A7340", "#F0D59C"),
        err: { ...role("#381418", "#A8545A", "#F7ABA3"), line: "#F7ABA3" },
        info: role("#18284A", "#4D6BB0", "#B9C8FF"),
        man: role("#56428A", "#7864B0", "#F2ECFF"),
        neu: role("#17263B", "#5A6C8C", "#C5C5D6"),
      },
      borderRadius: { sm: "4px", DEFAULT: "8px", md: "12px", ctl: "8px", card: "12px" },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "Roboto", '"Helvetica Neue"', "Arial", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      fontSize: {
        "headline-lg": ["24px", { lineHeight: "32px", letterSpacing: "-0.3px", fontWeight: "600" }],
        "headline-md": ["18px", { lineHeight: "26px", letterSpacing: "-0.2px", fontWeight: "600" }],
        "title-md": ["15px", { lineHeight: "22px", letterSpacing: "-0.1px", fontWeight: "600" }],
        "body-md": ["14px", { lineHeight: "20px" }],
        "body-sm": ["13px", { lineHeight: "18px" }],
        "label-lg": ["14px", { lineHeight: "20px", fontWeight: "500" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0.1px", fontWeight: "500" }],
        "mono-sm": ["12px", { lineHeight: "16px", fontWeight: "500" }],
        // Наявні імена — на шкалі handoff.
        h1: ["24px", { lineHeight: "32px", letterSpacing: "-0.3px", fontWeight: "600" }],
        h2: ["18px", { lineHeight: "26px", letterSpacing: "-0.2px", fontWeight: "600" }],
        h3: ["15px", { lineHeight: "22px", letterSpacing: "-0.1px", fontWeight: "600" }],
        body: ["14px", { lineHeight: "20px" }],
        small: ["13px", { lineHeight: "18px" }],
      },
      // Рухомий відрізок смуги очікування (без відсотків: показує лише, що екран «очікує»).
      keyframes: {
        "gm-slide": { "0%": { transform: "translateX(-105%)" }, "100%": { transform: "translateX(263%)" } },
      },
      animation: {
        "gm-slide": "gm-slide 4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
