// Дизайн-токени GroupMatch: світла тема, плоский мінімалізм без тіней і градієнтів.
// Джерело — узгоджене дизайн-полотно; кожна семантична роль має три значення: фон, межа, текст.
const role = (bg, bd, fg) => ({ bg, bd, fg });

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#14204A",
        muted: "#5A6585",
        line: "#DCE2F0",
        // Межі полів, чекбоксів і кіл кроків: контраст ≥3:1 на білому й на soft (WCAG 1.4.11).
        "line-strong": "#8390B8",
        bar: "#DCE6FA",
        "bar-bd": "#C3D3F4",
        "bar-fg": "#1F2F66",
        page: "#F3F5FB",
        soft: "#F8FAFE",
        navy: "#101F5A",
        brand: "#A9BEF7",
        footer: "#0A1540",
        "footer-fg": "#B7C0DE",
        accent: "#2347B0",
        "accent-hover": "#1B3A94",
        halo: "#BCD0F5",
        ok: role("#E4F4E7", "#B5DEBE", "#1E6B30"),
        warn: role("#FDF0DC", "#F0CF9B", "#8A4B05"),
        err: { ...role("#FCE8E8", "#F2BABA", "#9B1C1C"), line: "#B42323" },
        info: role("#E6EFFD", "#BCD0F5", "#1D43A3"),
        man: role("#F6E8FB", "#E2BEF0", "#7A2E9E"),
        neu: role("#EEF0F6", "#D5D9E6", "#4A5472"),
      },
      borderRadius: { ctl: "8px", card: "12px" },
      fontFamily: {
        sans: ['-apple-system', "BlinkMacSystemFont", '"Segoe UI"', "Roboto", '"Helvetica Neue"', "Arial", "sans-serif"],
      },
      fontSize: {
        h1: ["28px", { lineHeight: "36px", letterSpacing: "-0.01em", fontWeight: "600" }],
        h2: ["20px", { lineHeight: "28px", fontWeight: "600" }],
        h3: ["16px", { lineHeight: "24px", fontWeight: "600" }],
        body: ["15px", { lineHeight: "24px" }],
        small: ["13px", { lineHeight: "20px" }],
      },
      // Рухомий відрізок смуги очікування (без відсотків: показує лише, що екран «очікує»).
      keyframes: {
        "gm-slide": { "0%": { transform: "translateX(-105%)" }, "100%": { transform: "translateX(263%)" } },
      },
      animation: {
        "gm-slide": "gm-slide 1.6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
