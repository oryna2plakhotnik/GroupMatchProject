import { describe, expect, it } from "vitest";
import { notConfirmedMessage, notConfirmedReasons } from "./notConfirmedReasons";

// Чому «Підтвердити розклад» не підтвердив групи. Причини повертає сервер у `details[].code` відповіді
// `409 GROUP_INCOMPLETE` (api.md §6); клієнт лише підписує коди й не виводить власних правил повноти.

const DUPLICATE = "нерозв’язаний дубль групи";
const UNPLACED = "є заняття (у групі чи спільна лекція) без відомих часу, тижнів чи підтвердженого періоду";
const NO_LESSONS = "у групі немає занять";
const RECORD = "є нерозв’язані записи розкладу, що можуть стосуватися групи";
const OTHER = "неповні або некоректні дані";

describe("notConfirmedReasons", () => {
  it("без пропущених груп причин немає", () => {
    expect(notConfirmedReasons({})).toEqual([]);
  });

  it.each([
    ["UNRESOLVED_DUPLICATE", DUPLICATE],
    ["UNPLACED_LESSON", UNPLACED],
    ["NO_LESSONS", NO_LESSONS],
    ["UNRESOLVED_RECORD", RECORD],
  ])("код %s підписано", (code, label) => {
    expect(notConfirmedReasons({ g1: [code] })).toEqual([label]);
  });

  it("порядок сталий (дубль, заняття без даних, немає занять, нерозвʼязані записи) і не залежить від порядку кодів", () => {
    expect(notConfirmedReasons({ g1: ["UNRESOLVED_RECORD", "NO_LESSONS", "UNPLACED_LESSON", "UNRESOLVED_DUPLICATE"] })).toEqual([
      DUPLICATE,
      UNPLACED,
      NO_LESSONS,
      RECORD,
    ]);
  });

  it("обʼєднує причини кількох груп без повторів", () => {
    expect(
      notConfirmedReasons({ g1: ["UNPLACED_LESSON"], g2: ["UNPLACED_LESSON", "UNRESOLVED_DUPLICATE"] }),
    ).toEqual([DUPLICATE, UNPLACED]);
  });

  it("група без жодної відомої причини (стара відповідь без details, невідомий код) дає запасну причину", () => {
    expect(notConfirmedReasons({ g1: [] })).toEqual([OTHER]);
    expect(notConfirmedReasons({ g1: ["SOMETHING_NEW"] })).toEqual([OTHER]);
    expect(notConfirmedReasons({ g1: ["UNPLACED_LESSON"], g2: [] })).toEqual([UNPLACED, OTHER]);
  });
});

describe("notConfirmedMessage", () => {
  it("повідомлення з кількістю й причинами", () => {
    expect(notConfirmedMessage(2, [DUPLICATE, UNPLACED])).toBe(`Не підтверджено: 2. Причини: ${DUPLICATE}; ${UNPLACED}.`);
  });

  it("без причин — лише кількість", () => {
    expect(notConfirmedMessage(1, [])).toBe("Не підтверджено: 1.");
  });
});
