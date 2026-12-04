import { describe, expect, it } from "vitest";
import addPage from "./AddDataPage.tsx?raw";
import checkPage from "./CheckPage.tsx?raw";
import resultPage from "./ResultPage.tsx?raw";

// UX /add: розмітка сторінки перевіряється за вихідним кодом (як AddDataPage.guide.test.tsx): сторінка залежить від
// сесії й запитів, а середовище тестів — node без jsdom. Остаточний вигляд — ручна перевірка в браузері.

const at = (src: string, needle: string) => {
  const i = src.indexOf(needle);
  expect(i, `немає «${needle}»`).toBeGreaterThanOrEqual(0);
  return i;
};

describe("AddDataPage: порядок блоків", () => {
  it("Stepper стоїть поза вузьким контейнером контенту (848 px)", () => {
    expect(at(addPage, "<Stepper")).toBeLessThan(at(addPage, "max-w-[848px]"));
  });

  it("«Як обробляються ваші дані» — над картками завантаження (US-02: пояснено до першого завантаження)", () => {
    expect(at(addPage, "<PrivacyNote")).toBeLessThan(at(addPage, "<InpUpload"));
    expect(at(addPage, "<PrivacyNote")).toBeLessThan(at(addPage, "<ScheduleUpload"));
  });

  it("довідка «Які файли потрібні» — після блоків завантаження й дії переходу до перевірки", () => {
    const upload = at(addPage, "<ScheduleUpload");
    const next = at(addPage, "Перейти до перевірки");
    const guide = at(addPage, "<DataPrepGuide");
    expect(upload).toBeLessThan(next);
    expect(next).toBeLessThan(guide);
  });

  it("PrivacyNote показується завжди, а не лише поки ІНП не завантажено", () => {
    expect(addPage).not.toMatch(/!inpFile\s*&&\s*<PrivacyNote/);
    expect(addPage).toMatch(/<PrivacyNote\s*\/>/);
  });

  it("початковий стан: картки однакової висоти; після завантаження — природна висота", () => {
    expect(addPage).toMatch(/items-stretch/);
    expect(addPage).toMatch(/items-start/);
  });

  it("зберігає правила переходу: посилання /check лише за готового ІНП, інакше неактивна кнопка", () => {
    expect(addPage).toContain('to="/check"');
    expect(addPage).toMatch(/<Button disabled/);
  });
});

describe("Stepper на інших сторінках", () => {
  it("/check (очікування аналізу): Stepper поза вузьким контейнером", () => {
    const waiting = checkPage.slice(at(checkPage, "view.kind === \"waiting\""));
    expect(at(waiting, "<Stepper")).toBeLessThan(at(waiting, "max-w-[848px]"));
  });

  it("/result: ReportNotice іде в потоці одразу після Stepper (див. ReportNotice.placement.test.tsx)", () => {
    expect(at(resultPage, "<Stepper current={4}")).toBeLessThan(at(resultPage, "<ReportNotice"));
  });
});
