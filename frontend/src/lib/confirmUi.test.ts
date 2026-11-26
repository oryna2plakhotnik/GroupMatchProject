import { describe, expect, it } from "vitest";
import {
  canDeclareNoClasses,
  currentResult,
  failedFileLabel,
  isDisciplineType,
  isSemester,
  semesterChange,
} from "./confirmUi";

describe("currentResult: підсумок POST /input/confirm лише для актуальної ревізії", () => {
  const response = { meta: { inputRevision: 5 }, data: "x" };

  it("показує відповідь, якщо ревізія збігається з поточною", () => {
    expect(currentResult(response, 5)).toBe(response);
  });

  it("ховає відповідь після зміни даних (поточна ревізія більша)", () => {
    expect(currentResult(response, 6)).toBeUndefined();
  });

  it("без відповіді нічого не показує", () => {
    expect(currentResult(undefined, 5)).toBeUndefined();
  });
});

describe("semesterChange: що робити при виборі семестру в картці дисципліни", () => {
  it("той самий семестр — нічого", () => {
    expect(semesterChange("AUTUMN", "AUTUMN", "AUTUMN")).toBe("NONE");
  });

  it("семестр сесії — PATCH одразу, без діалогу", () => {
    expect(semesterChange("AUTUMN", null, "AUTUMN")).toBe("PATCH");
    expect(semesterChange("AUTUMN", "SPRING", "AUTUMN")).toBe("PATCH");
  });

  it("інший семестр — спершу діалог підтвердження, запиту немає", () => {
    expect(semesterChange("SPRING", "AUTUMN", "AUTUMN")).toBe("CONFIRM");
    expect(semesterChange("SPRING", null, "AUTUMN")).toBe("CONFIRM");
  });
});

describe("типові перевірки значень без приведення типів", () => {
  it("isDisciplineType приймає лише типи контракту", () => {
    expect(isDisciplineType("MANDATORY")).toBe(true);
    expect(isDisciplineType("ELECTIVE_PROFESSIONAL")).toBe(true);
    expect(isDisciplineType("ELECTIVE_FREE_CHOICE")).toBe(true);
    expect(isDisciplineType("")).toBe(false);
    expect(isDisciplineType("toString")).toBe(false);
  });

  it("isSemester приймає лише семестри контракту", () => {
    expect(isSemester("AUTUMN")).toBe(true);
    expect(isSemester("SPRING")).toBe(true);
    expect(isSemester("SUMMER")).toBe(true);
    expect(isSemester("WINTER")).toBe(false);
    expect(isSemester("constructor")).toBe(false);
  });
});

describe("failedFileLabel: перелік неопрацьованих файлів без назви файлу (може містити ПІБ чи заліковку)", () => {
  it("називає тип файлу й показує повідомлення помилки", () => {
    const file = {
      filename: "Іваненко_123456.pdf",
      sourceType: "INP" as const,
      error: { message: "Не вдалося прочитати PDF." },
    };
    const label = failedFileLabel(file);
    expect(label).toBe("Файл ІНП: Не вдалося прочитати PDF.");
    expect(label).not.toContain("Іваненко");
  });

  it("розклад без повідомлення — лише тип файлу", () => {
    const file = {
      filename: "розклад_Петренко.xlsx",
      sourceType: "SCHEDULE" as const,
      error: null,
    };
    expect(failedFileLabel(file)).toBe("Файл розкладу");
  });
});

describe("canDeclareNoClasses: коли пропонувати «Немає планових занять»", () => {
  const groups = (...statuses: string[]) =>
    statuses.map((status) => ({ status })) as { status: "COMPLETE" | "UNCHECKED_MISSING_DATA" }[];

  it("дисципліна без груп — пропонує", () => {
    expect(canDeclareNoClasses({ status: "NOT_FOUND_IN_SCHEDULE" }, [])).toBe(true);
  });

  it("лише неперевірені групи — пропонує", () => {
    expect(
      canDeclareNoClasses({ status: "CONFIRMED" }, groups("UNCHECKED_MISSING_DATA", "UNCHECKED_MISSING_DATA")),
    ).toBe(true);
  });

  it("відповідник ще не підтверджено, підтверджених груп немає — пропонує", () => {
    expect(canDeclareNoClasses({ status: "NEEDS_MATCHING_CONFIRMATION" }, [])).toBe(true);
  });

  it("є хоча б одна підтверджена група (COMPLETE) — не пропонує", () => {
    expect(canDeclareNoClasses({ status: "CONFIRMED" }, groups("UNCHECKED_MISSING_DATA", "COMPLETE"))).toBe(false);
    expect(canDeclareNoClasses({ status: "NEEDS_MATCHING_CONFIRMATION" }, groups("COMPLETE"))).toBe(false);
  });

  it("NO_SCHEDULED_CLASSES — завжди доступне повернення регулярних занять, навіть за COMPLETE-групи", () => {
    expect(canDeclareNoClasses({ status: "NO_SCHEDULED_CLASSES" }, [])).toBe(true);
    expect(canDeclareNoClasses({ status: "NO_SCHEDULED_CLASSES" }, groups("COMPLETE"))).toBe(true);
  });
});
