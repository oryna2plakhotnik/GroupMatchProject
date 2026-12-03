import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SaveNote } from "../../report/reportFlow";
import ReportNotice from "./ReportNotice";

// Повідомлення про завантаження звіту — окремий банер над індикатором (макет Stitch «Крок 4 · Варіант 2»):
// «Звіт завантажено» + «HTML-файл збережено на ваш пристрій.», із кнопкою закриття.

const ok: SaveNote = { tone: "ok", title: "Звіт завантажено", text: "HTML-файл збережено на ваш пристрій." };
const render = (note: SaveNote) => renderToStaticMarkup(<ReportNotice note={note} onDismiss={() => {}} />);

describe("ReportNotice", () => {
  it("успіх: заголовок, пояснення, зелений тон і кнопка закриття", () => {
    const html = render(ok);
    expect(html).toContain("Звіт завантажено");
    expect(html).toContain("HTML-файл збережено на ваш пристрій.");
    expect(html).toContain("border-ok-bd");
    expect(html).toContain('aria-label="Закрити повідомлення"');
  });

  it("успіх оголошується екранним зчитувачем ввічливо (role=status)", () => {
    expect(render(ok)).toContain('role="status"');
  });

  it("попередження без заголовка показує лише текст у жовтому тоні", () => {
    const html = render({ tone: "warn", text: "Результат оновився — перегляньте його й збережіть ще раз" });
    expect(html).toContain("Результат оновився");
    expect(html).toContain("border-warn-bd");
    expect(html).toContain('aria-label="Закрити повідомлення"');
  });

  it("помилка — role=alert", () => {
    const html = render({ tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("border-err-bd");
  });

  // Макет Stitch «Крок 4 · Варіант 2»: компактний банер, заголовок і пояснення в одному рядку.
  it("заголовок і пояснення в одному рядку (без блокових абзаців) дрібним шрифтом", () => {
    const html = render(ok);
    // Не `<p`: цей префікс збігся б із `<path` в іконці.
    expect(html).not.toMatch(/<p[ >]/);
    expect(html).toContain("text-[13px]");
    expect(html.indexOf("Звіт завантажено")).toBeLessThan(html.indexOf("HTML-файл збережено"));
  });

  it("банер лежить поверх відступу між блоками (absolute), тож не зсуває решту сторінки", () => {
    const cls = render(ok).match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(cls).toContain("absolute");
    expect(cls).toContain("top-full");
  });

  // Банер стоїть між блоками «Кроки» й «Оцінка сумісності груп»: проміжок space-y-6 = 24 px, банер заввишки 30 px
  // (border 2 + py-1 8 + рядок 20) центровано в ньому, тож він на 3 px заходить на край кожного з блоків.
  it("банер центровано між кроками й оцінкою: зсув -3px від низу кроків, розмір не зменшено", () => {
    const html = render(ok);
    const wrapper = html.match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(wrapper).toContain("mt-[-3px]");
    expect(wrapper).not.toContain("bottom-full");
    expect(html).toContain("py-1 ");
    expect(html).toContain("h-6 w-6");
  });
});
