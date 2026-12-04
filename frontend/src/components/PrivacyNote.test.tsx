import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyNote from "./PrivacyNote";

// US-02 (НП-7): гарантії конфіденційності до першого завантаження. Перевіряється зміст вимог, а не дослівний текст.

const html = renderToStaticMarkup(<PrivacyNote />);
const text = html
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")
  .toLowerCase();

describe("PrivacyNote: US-02", () => {
  it("згортуваний <details>, закритий за замовчуванням", () => {
    expect(html).toContain("<details");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(text).toContain("як обробляються ваші дані");
  });

  it("каже, які дані зчитуються, і що ПІБ, номер заліковки й дата не зчитуються та не зберігаються", () => {
    expect(text).toMatch(/назви.*семестри.*типи|семестри.*типи.*назви/);
    expect(text).toContain("піб");
    expect(text).toContain("номер заліковки");
    expect(text).toMatch(/не зчитуються/);
    expect(text).toMatch(/не зберігаються/);
    expect(text).toMatch(/не використовуються для підбору/);
  });

  it("пояснює, для чого зчитуються дані (US-02: «для чого»)", () => {
    expect(text).toMatch(/щоб показати перелік дисциплін/);
  });

  it("оригінал видаляється після обробки незалежно від результату", () => {
    expect(text).toMatch(/оригінал/);
    expect(text).toMatch(/видаляються одразу після обробки/);
    expect(text).toMatch(/незалежно від результату/);
  });

  it("доступ лише поточної сесії без облікового запису, 7 днів після останньої дії, потім планове очищення", () => {
    expect(text).toMatch(/лише поточна сесія/);
    expect(text).toContain("без облікового запису");
    expect(text).toMatch(/7 днів після останньої дії/);
    expect(text).toMatch(/доступ припиняється/);
    expect(text).toMatch(/планового очищення/);
  });

  it("не містить межі продукту про САЗ (вона на головній) і не заявляє про HTTPS без перевірки", () => {
    expect(text).not.toContain("саз");
    expect(text).not.toContain("https");
  });
});
