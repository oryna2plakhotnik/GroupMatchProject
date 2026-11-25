// Дизайн-токени GroupMatch: темна тема, плоский мінімалізм без тіней і градієнтів.
// Джерело — макет у Figma (файл «groupmatch»); кожна семантична роль має три значення: фон, межа, текст.
const role = (bg, bd, fg) => ({ bg, bd, fg });

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#D3E4FE",
        muted: "#C5C5D6",
        line: "#444654",
        // Межі полів, чекбоксів і кіл кроків: контраст ≥3:1 на фоні сторінки, картки й полів (`soft`), WCAG 1.4.11.
        "line-strong": "#666B8A",
        // Контур вторинних кнопок.
        outline: "#8E90A2",
        page: "#031427",
        // Картка та шапка/підвал.
        card: "#000F21",
        // Вкладені поверхні всередині картки й поля форм.
        soft: "#0B1C30",
        // Вибраний сегмент, тональна кнопка.
        sel: "#374669",
        "sel-hover": "#46567F",
        navy: "#000F21",
        brand: "#BAC3FF",
        footer: "#000F21",
        "footer-fg": "#C5C5D6",
        // Акцент для тексту, посилань, іконок і фокусу: світлий лавандовий (на темному фоні читається добре).
        accent: "#BAC3FF",
        // Заливка головних дій (кнопка, вибраний фільтр, поточний крок): приглушений індиго зі світлим текстом.
        // Майже білий лавандовий як заливка сліпить після тривалої роботи; тут світлота в ~3.7 раза нижча,
        // текст — 5.6:1, заливка до фону — 3.0:1.
        primary: "#4A5AB5",
        "primary-hover": "#5566C4",
        "on-primary": "#F2F4FF",
        halo: "#7F8BD6",
        ok: role("#005320", "#1F7A3E", "#7FFC97"),
        warn: role("#332B1A", "#7A6A47", "#F2DFB3"),
        err: { ...role("#3F1214", "#7F2A2E", "#FFB4AB"), line: "#FF8A80" },
        info: role("#1A2A4D", "#3B4F85", "#B9C8FF"),
        man: role("#56428A", "#7864B0", "#F2ECFF"),
        neu: role("#1B2B40", "#444654", "#C5C5D6"),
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
        "gm-slide": "gm-slide 4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
