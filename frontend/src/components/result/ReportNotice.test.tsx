import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SaveNote } from "../../report/reportFlow";
import ReportNotice from "./ReportNotice";

// Повідомлення про завантаження звіту — окремий банер над індикатором (макет Stitch «Крок 4 · Варіант 2»):
// «Звіт завантажено» + «HTML-файл збережено на ваш пристрій.», із кнопкою закриття.

// Дерево елементів без DOM: знаходить обробник кнопки «Закрити повідомлення» (компонент без хуків).
function findDismiss(node: ReactNode): (() => void) | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findDismiss(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const props = node.props as { onClick?: () => void; children?: ReactNode; "aria-label"?: string };
  if (node.type === "button" && props["aria-label"] === "Закрити повідомлення") return props.onClick ?? null;
  return findDismiss(props.children);
}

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

  // Рев'ю #208: попередження означає, що файл не створено, тож скрінрідер має його оголосити.
  it("попередження оголошується екранним зчитувачем (role=alert)", () => {
    expect(render({ tone: "warn", text: "Результат оновився — перегляньте його й збережіть ще раз" })).toContain('role="alert"');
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
    expect(html.indexOf("Звіт завантажено")).toBeLessThan(html.indexOf("HTML-файл збережено"));
  });

  it("банер лежить поверх відступу (absolute), тож не зсуває решту сторінки", () => {
    const cls = render(ok).match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";
    expect(cls).toContain("absolute");
  });

  it("кнопка × викликає onDismiss", () => {
    let dismissed = 0;
    const tree = ReportNotice({ note: ok, onDismiss: () => void dismissed++ });
    const onClick = findDismiss(tree);
    expect(onClick).not.toBeNull();
    onClick!();
    expect(dismissed).toBe(1);
  });
});
