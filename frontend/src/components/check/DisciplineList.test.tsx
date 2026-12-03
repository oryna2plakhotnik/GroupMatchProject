import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO } from "../../api";
import DisciplineList from "./DisciplineList";

// Список дисциплін Master-Detail: прогрес перевірки, фільтри й вибір. Стани й повноту визначає backend; тут лише
// подання. Клавіатура й фокус перевіряються вручну (чекліст PR).

const d = (id: string, name: string, status: string, dataComplete: boolean) =>
  ({ id, name, status, dataComplete }) as unknown as DisciplineDTO;
const items = [
  d("d1", "Методи оптимізації", "CONFIRMED", false),
  d("d2", "Чисельні методи", "NEEDS_MATCHING_CONFIRMATION", false),
  d("d3", "Теорія алгоритмів", "NOT_FOUND_IN_SCHEDULE", false),
  d("d4", "Мова розмітки LaTeX", "CONFIRMED", true),
  d("d5", "Психологія", "NO_SCHEDULED_CLASSES", true),
];

const render = (over: Partial<Parameters<typeof DisciplineList>[0]> = {}) =>
  renderToStaticMarkup(
    <DisciplineList
      items={items}
      selectedId="d2"
      filter="all"
      counts={{ all: 5, attention: 3, complete: 2 }}
      progress={{ complete: 2, total: 5 }}
      onSelect={() => {}}
      onFilter={() => {}}
      {...over}
    />,
  );

describe("DisciplineList: дія над переліком", () => {
  it("слот listAction показується в картці прогресу після фільтрів", () => {
    const html = render({ listAction: <button>Підтвердити перелік дисциплін</button> });
    const card = html.slice(0, html.indexOf("<nav"));
    expect(card).toContain("Підтвердити перелік дисциплін");
    expect(card.indexOf("Усі (5)")).toBeLessThan(card.indexOf("Підтвердити перелік дисциплін"));
  });

  it("без listAction картка прогресу лишається як була", () => {
    expect(render()).not.toContain("Підтвердити перелік дисциплін");
  });
});

describe("DisciplineList: без внутрішньої прокрутки", () => {
  it("перелік дисциплін показується повністю, без контейнера прокрутки", () => {
    expect(render()).not.toContain("overflow-y-auto");
  });
});

describe("DisciplineList", () => {
  const html = render();

  it("навігація з доступною назвою, кожна дисципліна — кнопка з її назвою", () => {
    expect(html).toContain('aria-label="Дисципліни ІНП"');
    for (const item of items) expect(html).toContain(item.name);
    expect(html.match(/<button[^>]*aria-current/g)).toHaveLength(1);
  });

  it("вибрана позначена aria-current, інші — ні", () => {
    expect(html).toMatch(/aria-current="true"[^>]*>[\s\S]*?Чисельні методи/);
    expect(render({ selectedId: null })).not.toContain("aria-current");
  });

  it("значки станів: одна найважливіша ознака на дисципліну", () => {
    expect(html).toContain("Дані неповні");
    expect(html).toContain("Підтвердьте відповідник");
    expect(html).toContain("Не знайдено в розкладах");
    expect(html).toContain("Дані повні");
    expect(html).toContain("Дані повні · без занять");
  });

  it("фільтри з лічильниками, активний позначено aria-pressed", () => {
    expect(html).toContain("Усі (5)");
    expect(html).toContain("Потребують дій (3)");
    expect(html).toContain("Повні (2)");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(render({ filter: "attention" })).toMatch(/aria-pressed="true"[^>]*>[\s\S]{0,80}Потребують дій/);
  });

  it("прогрес перевірки: число й смуга з aria-атрибутами", () => {
    expect(html).toContain("2 з 5");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="2"');
    expect(html).toContain('aria-valuemax="5"');
  });

  it("порожній результат фільтра: пояснення й кнопка скидання фільтра", () => {
    const empty = render({ items: [], selectedId: null, filter: "complete" });
    expect(empty).toContain("За обраним фільтром дисциплін немає");
    expect(empty).toContain("Скинути фільтр");
  });

  it("без фільтрів і дисциплін скидати нічого: кнопки скидання немає", () => {
    const none = render({ items: [], selectedId: null, filter: "all", counts: { all: 0, attention: 0, complete: 0 }, progress: { complete: 0, total: 0 } });
    expect(none).not.toContain("Скинути фільтр");
  });
});
