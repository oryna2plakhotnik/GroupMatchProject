import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SaveNote } from "../../report/reportFlow";
import ReportNotice from "./ReportNotice";

// Повідомлення про завантаження звіту — окремий банер над індикатором (макет Stitch «Крок 4 · Варіант 2»):
// «HTML-звіт завантажено», із кнопкою закриття; лежить у потоці під індикатором (не перекриває шапку).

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

const ok: SaveNote = { tone: "ok", text: "HTML-звіт завантажено" };
const render = (note: SaveNote) => renderToStaticMarkup(<ReportNotice note={note} onDismiss={() => {}} />);

describe("ReportNotice", () => {
  it("успіх: заголовок, пояснення, зелений тон і кнопка закриття", () => {
    const html = render(ok);
    expect(html).toContain("HTML-звіт завантажено");
    expect(html).not.toContain("HTML-файл збережено");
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

  // Банер з заголовком (попередження/помилка) лишає заголовок і текст в одному рядку, дрібним шрифтом.
  it("заголовок і текст в одному рядку (без блокових абзаців)", () => {
    const html = render({ tone: "warn", title: "Увага", text: "Пояснення." });
    // Не `<p`: цей префікс збігся б із `<path` в іконці.
    expect(html).not.toMatch(/<p[ >]/);
    expect(html.indexOf("Увага")).toBeLessThan(html.indexOf("Пояснення."));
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
