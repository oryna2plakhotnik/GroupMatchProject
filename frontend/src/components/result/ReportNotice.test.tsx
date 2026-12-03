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

  it("банер лежить поверх відступу між шапкою й контентом (absolute), тож не зсуває решту сторінки", () => {
    const cls = renderToStaticMarkup(<ReportNotice note={ok} onDismiss={() => {}} />).match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(cls).toContain("absolute");
    expect(cls).toContain("bottom-full");
  });

  // Проміжок між шапкою й контентом: py-6 (24 px) на мобільному, md:py-8 (32 px) на desktop (Layout). Банер заввишки 26 px
  // (border 2 + py-0.5 4 + рядок 20) має лишати однакові відступи зверху й знизу: 3 px на desktop; на мобільному він на 1 px
  // вищий за проміжок.
  it("банер центровано в проміжку між шапкою й індикатором: висота 26 px і симетричні відступи", () => {
    const html = render(ok);
    const wrapper = html.match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(wrapper).toContain("md:mb-[3px]");
    expect(wrapper).toContain("mb-[-1px]");
    expect(html).toContain("py-0.5");
    expect(html).toContain("h-5 w-5");
    expect(wrapper).not.toContain("mb-0.5");
  });
});
