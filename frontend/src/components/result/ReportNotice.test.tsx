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

  it("банер лежить поверх відступу над кроками (absolute, bottom-full), тож не зсуває решту сторінки", () => {
    const cls = render(ok).match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(cls).toContain("absolute");
    expect(cls).toContain("bottom-full");
    expect(cls).not.toContain("top-full");
  });

  // Банер стоїть між шапкою (GroupMatch) і блоком «Кроки». Проміжок = py-8 у main (32 px) + поле space-y-6 перед кроками
  // (24 px) = 56 px на desktop (py-6 + 24 = 48 px на мобільному). Банер заввишки 30 px (border 2 + py-1 8 + рядок 20)
  // центровано: 13 px (desktop) і 9 px (мобільний) від верху кроків, тобто по 13 px / 9 px до шапки й до кроків.
  it("банер центровано між шапкою й кроками, розмір не зменшено", () => {
    const html = render(ok);
    const wrapper = html.match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(wrapper).toContain("mb-[9px]");
    expect(wrapper).toContain("md:mb-[13px]");
    expect(html).toContain("py-1 ");
    expect(html).toContain("h-6 w-6");
  });
});
