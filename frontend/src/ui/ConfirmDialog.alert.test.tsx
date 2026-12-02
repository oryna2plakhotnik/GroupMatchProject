import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ConfirmDialog from "./ConfirmDialog";

// Діалоги підтвердження небезпечних дій (видалення, відхилення змін) — role="alertdialog": допоміжні технології
// озвучують їх одразу. Початковий фокус — на безпечній дії («Скасувати»): вона перша в порядку DOM, а нативний
// showModal() ставить фокус на перший фокусований елемент. Фактичний фокус перевіряється вручну (чекліст PR).

const noop = () => {};
const render = (alert?: boolean) =>
  renderToStaticMarkup(
    <ConfirmDialog open title="Видалити групу 1?" confirmLabel="Видалити" onConfirm={noop} onCancel={noop} alert={alert}>
      <p>Буде видалено групу 1.</p>
    </ConfirmDialog>,
  );

describe("ConfirmDialog: звичайний діалог", () => {
  it("без alert роль не змінюється", () => {
    expect(render()).not.toContain('role="alertdialog"');
  });
});

describe("ConfirmDialog: alert", () => {
  const html = render(true);

  it("role=alertdialog", () => {
    expect(html).toContain('role="alertdialog"');
  });

  it("доступна назва — заголовок діалогу", () => {
    const labelledby = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(labelledby).toBeTruthy();
    expect(html).toMatch(new RegExp(`<h2[^>]*id="${labelledby}"[^>]*>Видалити групу 1\\?</h2>`));
  });

  it("опис — текст наслідків, пов'язаний через aria-describedby", () => {
    const describedby = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(describedby).toBeTruthy();
    expect(html).toMatch(new RegExp(`id="${describedby}"[^>]*>.*Буде видалено групу 1\\.`, "s"));
  });

  it("безпечна дія «Скасувати» стоїть перед небезпечною, тож отримує початковий фокус", () => {
    expect(html.indexOf(">Скасувати<")).toBeGreaterThan(-1);
    expect(html.indexOf(">Скасувати<")).toBeLessThan(html.indexOf(">Видалити<"));
  });
});
