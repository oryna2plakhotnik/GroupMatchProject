import { describe, expect, it } from "vitest";
import {
  CATEGORY_LABELS,
  COMPATIBILITY_VIEWS,
  OVERLAP_KIND_LABELS,
  PLACEMENT_REASON_LABELS,
  PROOF_SCOPE_VIEWS,
  QUALIFICATION_VIEWS,
  categoryLabel,
  compatibilityView,
  inevitableLabel,
} from "./analysisLabels";

// Тексти й тони — `docs/epics/05-results-calendar.md` §6.5, §6.7 і §6.10 (тексти §6.10 затверджено Т1, задача #133).
// Тести затверджено Т1; суфікс П-1 не додається до NO_CONFLICT_FREE_GROUP (рішення Т1, PR #166).

const GLOBAL_FULL = { mode: "GLOBAL", coverage: "FULL" } as const;
const LOCAL_FULL = { mode: "LOCAL", coverage: "FULL" } as const;
const GLOBAL_PARTIAL = { mode: "GLOBAL", coverage: "PARTIAL" } as const;
const LOCAL_PARTIAL = { mode: "LOCAL", coverage: "PARTIAL" } as const;

describe("категорії дисциплін (§6.5)", () => {
  it("мають затверджені підписи", () => {
    expect(CATEGORY_LABELS).toEqual({
      ONLY_COMPATIBLE: "Єдина сумісна група",
      LINKED: "Пов’язані групи",
      INDEPENDENT: "Можна змінити окремо",
      NO_CONFLICT_FREE_GROUP: "Немає груп без накладок",
    });
  });

  it("без суфіксів за GLOBAL і FULL", () => {
    expect(categoryLabel("ONLY_COMPATIBLE", GLOBAL_FULL)).toBe("Єдина сумісна група");
  });

  it("додають «— локально за П-1» за LOCAL", () => {
    expect(categoryLabel("ONLY_COMPATIBLE", LOCAL_FULL)).toBe("Єдина сумісна група — локально за П-1");
    // Рішення Т1 (рев'ю PR #166, Б1): суфікс уже вбудований у визначення категорії, тож не додається.
    expect(categoryLabel("NO_CONFLICT_FREE_GROUP", LOCAL_FULL)).toBe("Немає груп без накладок");
  });

  it("додають «лише для перевіреної частини» за PARTIAL", () => {
    expect(categoryLabel("LINKED", GLOBAL_PARTIAL)).toBe("Пов’язані групи (лише для перевіреної частини)");
  });

  it("поєднують обидва суфікси", () => {
    expect(categoryLabel("INDEPENDENT", LOCAL_PARTIAL)).toBe(
      "Можна змінити окремо — локально за П-1 (лише для перевіреної частини)",
    );
  });
});

describe("GroupAnalysis.compatibility (§6.10)", () => {
  it("має затверджені підписи й тони", () => {
    expect(COMPATIBILITY_VIEWS.FEASIBLE).toMatchObject({ label: "Допустима група", tone: "ok" });
    expect(COMPATIBILITY_VIEWS.UNDETERMINED).toMatchObject({ label: "Допустимість не визначено", tone: "neu" });
    expect(COMPATIBILITY_VIEWS.NOT_FEASIBLE).toMatchObject({ label: "Немає безконфліктного варіанта", tone: "warn" });
    expect(COMPATIBILITY_VIEWS.UNCHECKED).toMatchObject({ label: "Не перевірено через неповні дані", tone: "neu" });
  });

  it("NOT_FEASIBLE і UNCHECKED ніколи не червоні (§6.5)", () => {
    expect(COMPATIBILITY_VIEWS.NOT_FEASIBLE.tone).not.toBe("err");
    expect(COMPATIBILITY_VIEWS.UNCHECKED.tone).not.toBe("err");
  });

  it("NOT_FEASIBLE за LOCAL отримує суфікс П-1", () => {
    expect(compatibilityView("NOT_FEASIBLE", LOCAL_FULL).label).toBe("Немає безконфліктного варіанта — локально за П-1");
  });

  it("FEASIBLE за LOCAL суфікса П-1 не отримує", () => {
    expect(compatibilityView("FEASIBLE", LOCAL_FULL).label).toBe("Допустима група");
  });

  it("FEASIBLE і NOT_FEASIBLE за PARTIAL отримують «лише для перевіреної частини»", () => {
    expect(compatibilityView("FEASIBLE", GLOBAL_PARTIAL).label).toBe("Допустима група (лише для перевіреної частини)");
    expect(compatibilityView("NOT_FEASIBLE", LOCAL_PARTIAL).label).toBe(
      "Немає безконфліктного варіанта — локально за П-1 (лише для перевіреної частини)",
    );
  });

  it("UNCHECKED і UNDETERMINED не отримують суфіксів за жодних умов", () => {
    for (const ctx of [LOCAL_FULL, GLOBAL_PARTIAL, LOCAL_PARTIAL]) {
      expect(compatibilityView("UNCHECKED", ctx).label).toBe("Не перевірено через неповні дані");
      expect(compatibilityView("UNDETERMINED", ctx).label).toBe("Допустимість не визначено");
    }
  });
});

describe("DisciplineAnalysis.qualification (§6.10)", () => {
  it("має затверджені підписи й тони", () => {
    expect(QUALIFICATION_VIEWS.ONLY_VERIFIED_OPTION).toMatchObject({ label: "Єдина серед перевірених варіантів", tone: "warn" });
    expect(QUALIFICATION_VIEWS.UNVERIFIED).toMatchObject({ label: "Не враховано в перевірці", tone: "neu" });
    expect(QUALIFICATION_VIEWS.NOT_FINISHED).toMatchObject({ label: "Перевірку не завершено", tone: "warn" });
    expect(QUALIFICATION_VIEWS.NO_GROUP_CHOICE).toMatchObject({ label: "Вибір групи не потрібен", tone: "neu" });
  });
});

describe("proofScope (§6.10)", () => {
  it("має затверджені підписи й тони", () => {
    expect(PROOF_SCOPE_VIEWS.FULL_PLAN).toMatchObject({ label: "Межі доведення: весь ІНП", tone: "info" });
    expect(PROOF_SCOPE_VIEWS.VERIFIED_SUBSET).toMatchObject({
      label: "Межі доведення: лише перевірена частина",
      tone: "warn",
    });
  });
});

describe("перетини (§6.7)", () => {
  it("підписи виду перетину", () => {
    expect(OVERLAP_KIND_LABELS).toEqual({
      CROSS_DISCIPLINE: "Перетин при поєднанні цих груп",
      ALTERNATIVE_GROUPS: "Альтернативні групи однієї дисципліни",
      INTERNAL_GROUP: "Внутрішня накладка групи — перевірте дані заняття",
      FIXED_LECTURES: "Перетин обов'язкових лекцій дисципліни без груп",
    });
  });

  it("isInevitable: три значення", () => {
    expect(inevitableLabel(true, "FULL")).toBe("Неминуча за перевіреними даними");
    expect(inevitableLabel(false, "FULL")).toBe("Можна уникнути іншим поєднанням");
    expect(inevitableLabel(null, "FULL")).toBe("Неминучість не встановлено");
  });

  it("isInevitable = null за PARTIAL називає причину «дані неповні»", () => {
    expect(inevitableLabel(null, "PARTIAL")).toBe("Неминучість не встановлено: дані неповні");
  });
});

describe("причини нерозміщення (§6.10)", () => {
  it("є текст для кожного з десяти кодів", () => {
    expect(PLACEMENT_REASON_LABELS).toEqual({
      MAPPING_UNCONFIRMED: "Зіставлення дисципліни не підтверджено",
      PERIOD_UNCONFIRMED: "Період навчання не підтверджено",
      UNRESOLVED_MEMBERSHIP: "Невідомо, до яких груп належить заняття",
      UNRESOLVED_DUPLICATE: "Є невирішений дубль заняття",
      UNSUPPORTED_LESSON_MODEL: "Такий тип заняття не підтримується",
      MISSING_DAY: "Не вказано день",
      MISSING_TIME: "Не вказано час",
      INVALID_TIME: "Час вказано некоректно",
      MISSING_WEEKS: "Не вказано тижні",
      AMBIGUOUS_DATA: "Дані неоднозначні, потрібне уточнення",
    });
  });
});
