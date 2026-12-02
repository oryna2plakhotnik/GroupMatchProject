import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Menu, { type MenuItem } from "./Menu";

// Рендер у рядок (середовище node): розмітка й атрибути доступності меню. Клавіатура, фокус, Esc і клік поза меню
// статичним рендером не перевіряються: це ручний чекліст PR (логіку клавіш покриває lib/menuKeys.test.ts).

const noop = () => {};
const items: MenuItem[] = [
  { id: "edit", label: "Змінити заняття", ariaLabel: "Змінити заняття: практичне, Вт 10:00", onSelect: noop },
  { id: "delete", label: "Видалити заняття", ariaLabel: "Видалити заняття: практичне, Вт 10:00", destructive: true, onSelect: noop },
];
const blocked: MenuItem = {
  id: "no-classes",
  label: "Немає планових занять",
  disabledReason: "Спершу скасуйте підтвердження груп.",
  onSelect: noop,
};

const render = (props: Partial<Parameters<typeof Menu>[0]> = {}) =>
  renderToStaticMarkup(<Menu id="trigger-1" label="Дії із заняттям: практичне, Вт 10:00" items={items} {...props} />);

describe("Menu: закрите", () => {
  const html = render();

  it("тригер — кнопка з доступною назвою, id і ознаками меню", () => {
    expect(html).toContain('id="trigger-1"');
    expect(html).toContain('aria-label="Дії із заняттям: практичне, Вт 10:00"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('type="button"');
  });

  it("пунктів у розмітці немає: закрите меню не експонує їх допоміжним технологіям", () => {
    expect(html).not.toContain('role="menu"');
    expect(html).not.toContain("menuitem");
    expect(html).not.toContain("Змінити заняття");
    expect(html).not.toContain("aria-controls");
  });
});

describe("Menu: відкрите", () => {
  const html = render({ defaultOpen: true });

  it("тригер повідомляє, що меню відкрите, і керує ним", () => {
    expect(html).toContain('aria-expanded="true"');
    const controls = /aria-controls="([^"]+)"/.exec(html)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toContain(`id="${controls}"`);
  });

  it("список із role=menu й назвою; кожен пункт — menuitem поза порядком табуляції", () => {
    expect(html).toContain('role="menu"');
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(2);
  });

  it("пункти мають видимий підпис і контекстну доступну назву", () => {
    expect(html).toContain(">Змінити заняття<");
    expect(html).toContain('aria-label="Змінити заняття: практичне, Вт 10:00"');
    expect(html).toContain('aria-label="Видалити заняття: практичне, Вт 10:00"');
  });

  it("доступні пункти не позначено недоступними", () => {
    expect(html).not.toContain('aria-disabled="true"');
  });
});

describe("Menu: недоступні пункти", () => {
  it("заблокований пункт лишається в меню з поясненням, пов'язаним через aria-describedby", () => {
    const html = render({ defaultOpen: true, items: [blocked] });
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Спершу скасуйте підтвердження груп.");
    const described = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(described).toBeTruthy();
    expect(html).toContain(`id="${described}"`);
  });

  it("поки триває інша зміна даних (busy), усі пункти недоступні, але фокусовані (aria-disabled, не disabled)", () => {
    const html = render({ defaultOpen: true, busy: true });
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(html).not.toContain('disabled=""');
  });

  it("тригер під час busy не блокується: меню можна відкрити й закрити", () => {
    const html = render({ busy: true });
    expect(html).not.toContain("aria-disabled");
  });
});
