import { describe, expect, it } from "vitest";
import { DATA_PREP } from "./serviceScope";

// US-01: скорочена довідка «Які файли потрібні» зберігає всі вимоги чек-листа. Доповнює serviceScope.test.ts,
// не замінює його. Один спільний текст для `/` і `/add`.

const lines = [...DATA_PREP.items, ...DATA_PREP.structure, ...DATA_PREP.unsupported, ...DATA_PREP.rules];
const all = lines.join(" ").toLowerCase();

describe("DATA_PREP: збережені вимоги US-01", () => {
  it("ІНП: текстовий PDF з САЗ, дисципліни й стовпці семестрів", () => {
    expect(all).toMatch(/інп[^.]*текстовий pdf[^.]*саз/);
    expect(all).toContain("стовпці семестрів");
  });

  it("розклади всіх спеціальностей і факультетів за підтримуваним шаблоном", () => {
    expect(all).toContain("спеціальностей і факультетів");
    expect(all).toMatch(/шаблон/);
  });

  it("поля шаблону: день, час, дисципліна, група, тижні, аудиторія; xlsx і docx однакові", () => {
    for (const w of ["день", "час", "дисципліна", "група", "тижні", "аудиторія"]) expect(all).toContain(w);
    expect(all).toMatch(/xlsx і docx[^.]*однакова структура/);
  });

  it("об'єднані клітинки, діапазони, переліки тижнів, кілька занять; неоднозначні записи — на уточнення", () => {
    expect(all).toMatch(/об’єднані клітинки/);
    expect(all).toContain("діапазони");
    expect(all).toMatch(/переліки[^.]*тижнів/);
    expect(all).toContain("кілька занять однієї групи");
    expect(all).toMatch(/неоднозначні[^.]*записи[^.]*уточнення/);
  });

  it("межі висновку: лабораторні не розглядаються, пропущений розклад — лише перевірена частина", () => {
    expect(all).toMatch(/вибір лабораторних груп не розглядається/);
    expect(all).toMatch(/пропущений розклад обмежує перевірку/);
    expect(all).toContain("лише перевіреної частини");
  });

  it("не підтримується: фото, скани без текстового шару, DOC, інші макети, календарні додатки", () => {
    const un = DATA_PREP.unsupported.join(" ").toLowerCase();
    expect(un).toMatch(/фотографії/);
    expect(un).toMatch(/скановані pdf без текстового шару/);
    expect(un).toMatch(/прямий імпорт doc/);
    expect(un).toMatch(/інші макети таблиць/);
    expect(un).toMatch(/календарні додатки/);
    expect(un).toMatch(/автоматичне опрацювання/); // US-01: не підтримується автоматичне опрацювання, а не самі додатки
    expect(un).not.toMatch(/вручну/);
  });

  it("можливість додати відсутнє заняття вручну — у «Правила вибору», а не серед непідтримуваного", () => {
    expect(DATA_PREP.rules.join(" ").toLowerCase()).toMatch(/вручну/);
  });

  it("текст справді скорочено: не більше 11 пунктів у чотирьох блоках (було 12)", () => {
    expect(lines.length).toBeLessThanOrEqual(11);
  });
});
