import { describe, expect, it } from "vitest";
import {
  AVAILABILITY,
  DATA_PREP,
  INTRO_LIMITS,
  SERVICE_DOES,
  SERVICE_DOES_NOT,
  SERVICE_LIMITS,
  serviceScopeText,
} from "./serviceScope";

// Тексти вступу (US-00, US-01; епік 6 §6.2–§6.3): перевіряються вимоги до змісту, а не дослівні формулювання.
const all = serviceScopeText().toLowerCase();

describe("serviceScope: US-00", () => {
  it("називає, що сервіс не записує в САЗ і не знає про вільні місця", () => {
    expect(all).toContain("саз");
    expect(all).toMatch(/не записує/);
    expect(all).toMatch(/вільні місця|вільних місць/);
  });

  it("вступ коротший: без пунктів про заміни та результат за неповних даних", () => {
    const text = [...SERVICE_DOES, ...INTRO_LIMITS].join(" ").toLowerCase();
    expect(text).not.toContain("не застосовує заміни");
    expect(text).not.toContain("за неповних даних");
  });

  it("вступ не містить окремого блоку «Що залишається за вами»", () => {
    expect(all).not.toMatch(/самостійно (перевіряєте|записуєтесь)/);
    expect(all).not.toContain("правильність і повноту даних");
  });

  it("не обіцяє побажань, фіксацій, виключень і застосування замін", () => {
    const limits = [...SERVICE_DOES_NOT, ...SERVICE_LIMITS].join(" ").toLowerCase();
    expect(limits).toMatch(/побажан/);
    expect(limits).toMatch(/фіксац/);
    expect(limits).toMatch(/виключ/);
  });

  it("описує календар «Усі заняття» теперішнім часом, без прикладу плану", () => {
    expect(all).toMatch(/усі заняття|всі заняття/);
    expect(SERVICE_DOES).toContain("Показує календар «Усі заняття»");
    expect(all).not.toMatch(/приклад плану|сумісна комбінація|діагностичн/);
  });

  it("не містить формулювань про гарантований запис чи місця", () => {
    expect(all).not.toMatch(/гаранту(є|ємо) (запис|місц)/);
    expect(all).not.toMatch(/найкращ(ий|ий) план|оптимальн/);
  });
});

describe("serviceScope: стисле вступ на старті", () => {
  const intro = [...SERVICE_DOES, ...INTRO_LIMITS];

  it("три списки вступу разом короткі: пункти без пояснень і повторів", () => {
    expect(intro.join("").length).toBeLessThan(520);
    for (const line of intro) expect(line.length).toBeLessThan(80);
  });

  it("«чого не робить» на старті: САЗ, вільні місця й конкуренція, побажання", () => {
    const limits = INTRO_LIMITS.join(" ").toLowerCase();
    for (const word of ["саз", "вільні місця", "конкуренц", "побажан", "виключен"])
      expect(limits).toContain(word);
  });

  it("фіксації на старті не згадуються (повний перелік меж лишається в SERVICE_DOES_NOT для звіту)", () => {
    expect(INTRO_LIMITS.join(" ").toLowerCase()).not.toContain("фіксац");
  });

  it("повні межі для HTML-звіту (SERVICE_DOES_NOT, SERVICE_LIMITS) не скорочено", () => {
    expect([...SERVICE_DOES_NOT, ...SERVICE_LIMITS].join(" ")).toContain("Для часткових даних висновки стосуються лише перевіреної частини.");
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
    // Підказка про ручне додавання відсутнього заняття тепер у «Правилах вибору» (рішення щодо UX /add).
    expect(DATA_PREP.rules.join(" ").toLowerCase()).toMatch(/вручну/);
  });

  it("описує вибір практичних, спільні лекції, лабораторні й вплив пропущеного розкладу", () => {
    const rest = [...DATA_PREP.structure, ...DATA_PREP.rules].join(" ").toLowerCase();
    expect(rest).toMatch(/практичн/);
    expect(rest).toMatch(/лекці/);
    expect(rest).toMatch(/лабораторн/);
    expect(rest).toMatch(/пропущен|відсутн.* розклад/);
    expect(rest).toMatch(/об’єднан|об'єднан/);
  });

  it("довідка не входить до вступу на старті", () => {
    expect(SERVICE_DOES.join(" ")).not.toContain("файли");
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
