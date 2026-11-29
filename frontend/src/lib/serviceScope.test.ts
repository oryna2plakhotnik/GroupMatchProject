import { describe, expect, it } from "vitest";
import { AVAILABILITY, DATA_PREP, SERVICE_DOES, SERVICE_DOES_NOT, SERVICE_LIMITS, serviceScopeText } from "./serviceScope";

// Тексти вступу (US-00, US-01; епік 6 §6.2–§6.3): перевіряються вимоги до змісту, а не дослівні формулювання.
const all = serviceScopeText().toLowerCase();

describe("serviceScope: US-00", () => {
  it("називає самостійний запис у САЗ і відсутність відомостей про вільні місця", () => {
    expect(all).toContain("саз");
    expect(all).toMatch(/самостійно/);
    expect(all).toMatch(/вільні місця|вільних місць/);
  });

  it("каже, що дані перевіряє студент, і що за неповних даних є межі висновків", () => {
    expect(all).toMatch(/перевіря(є|те) .*(дані|даних)|правильність і повноту/);
    expect(all).toMatch(/меж/);
  });

  it("не обіцяє побажань, фіксацій, виключень і застосування замін", () => {
    const limits = [...SERVICE_DOES_NOT, ...SERVICE_LIMITS].join(" ").toLowerCase();
    expect(limits).toMatch(/побажан/);
    expect(limits).toMatch(/фіксац/);
    expect(limits).toMatch(/виключ/);
  });

  it("описує календар як огляд усіх занять, а не персональний план чи приклад плану", () => {
    expect(all).toMatch(/усі заняття|всі заняття/);
    expect(all).toMatch(/не є персональним планом|не персональний план/);
    expect(all).not.toMatch(/приклад плану|сумісна комбінація|діагностичн/);
  });

  it("не містить формулювань про гарантований запис чи місця", () => {
    expect(all).not.toMatch(/гаранту(є|ємо) (запис|місц)/);
    expect(all).not.toMatch(/найкращ(ий|ий) план|оптимальн/);
  });
});

describe("serviceScope: US-01", () => {
  const prep = DATA_PREP.items.join(" ").toLowerCase();
  const unsupported = DATA_PREP.unsupported.join(" ").toLowerCase();

  it("перелічує ІНП (текстовий PDF) і розклади XLSX та DOCX", () => {
    expect(prep).toMatch(/інп/);
    expect(prep).toMatch(/pdf/);
    expect(prep).toMatch(/xlsx/);
    expect(prep).toMatch(/docx/);
  });

  it("пояснює, що розкладу власного курсу може бути недостатньо", () => {
    expect(prep).toMatch(/власного курсу/);
  });

  it("перелічує непідтримуване: фото, скани, DOC, інші макети, календарні додатки", () => {
    for (const word of ["фото", "скан", "doc", "макет", "календарн"]) expect(unsupported).toContain(word);
    expect(unsupported).toMatch(/вручну/);
  });

  it("описує вибір практичних, спільні лекції, лабораторні й вплив пропущеного розкладу", () => {
    const rest = [...DATA_PREP.structure, ...DATA_PREP.rules].join(" ").toLowerCase();
    expect(rest).toMatch(/практичн/);
    expect(rest).toMatch(/лекці/);
    expect(rest).toMatch(/лабораторн/);
    expect(rest).toMatch(/пропущен|відсутн.* розклад/);
    expect(rest).toMatch(/об’єднан|об'єднан/);
  });
});

describe("serviceScope: правдивість (6.3)", () => {
  it("кожна позиція «Поки доступно» має булеве значення, а реалізоване не подане як майбутнє", () => {
    for (const item of AVAILABILITY) expect(typeof item.ready).toBe("boolean");
    expect(AVAILABILITY.find((i) => i.key === "xlsx")?.ready).toBe(true);
    expect(AVAILABILITY.find((i) => i.key === "docx")?.ready).toBe(true);
  });

  it("описує, що сервіс робить, непорожніми пунктами", () => {
    expect(SERVICE_DOES.length).toBeGreaterThanOrEqual(3);
    for (const line of SERVICE_DOES) expect(line.trim().length).toBeGreaterThan(10);
  });

  it("не згадує орієнтири запису, доки US-22 не злито", () => {
    expect(all).not.toMatch(/орієнтир/);
  });
});
