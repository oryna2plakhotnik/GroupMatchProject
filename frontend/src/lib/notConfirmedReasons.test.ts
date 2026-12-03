import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import { notConfirmedMessage, notConfirmedReasons } from "./notConfirmedReasons";

// Чому «Підтвердити розклад» не підтвердив групи. Причини беруться з даних, які вже віддав сервер (`calendarPlacement`,
// issue `UNRESOLVED_DUPLICATE`); нових правил повноти немає.

const group = (id: string, lessonIds: string[]) => ({ id, lessonIds }) as unknown as GroupDTO;
const lesson = (id: string, type: "PRACTICE" | "LECTURE", reasons: string[] = []) =>
  ({
    id,
    type,
    calendarPlacement: { status: reasons.length > 0 ? "UNPLACED" : "PLACEABLE", reasons },
  }) as unknown as LessonDTO;

const DUPLICATE = "нерозв’язаний дубль групи";
const LECTURE = "спільна лекція має неповні дані";
const PRACTICE = "у групі є заняття з неповними даними";
const OTHER = "неповні або некоректні дані";

const reasons = (o: { groups: GroupDTO[]; lessons: LessonDTO[]; skipped?: string[]; duplicates?: string[] }) =>
  notConfirmedReasons({
    groups: o.groups,
    lessons: o.lessons,
    skippedGroupIds: o.skipped ?? o.groups.map((g) => g.id),
    duplicateGroupIds: new Set(o.duplicates ?? []),
  });

describe("notConfirmedReasons", () => {
  it("лише нерозвʼязаний дубль групи", () => {
    expect(
      reasons({
        groups: [group("g1", ["p1"])],
        lessons: [lesson("p1", "PRACTICE", ["UNRESOLVED_DUPLICATE"])],
        duplicates: ["g1"],
      }),
    ).toEqual([DUPLICATE]);
  });

  it("лише неповна спільна лекція", () => {
    expect(
      reasons({
        groups: [group("g1", ["p1", "lec"])],
        lessons: [lesson("p1", "PRACTICE"), lesson("lec", "LECTURE", ["MISSING_WEEKS"])],
      }),
    ).toEqual([LECTURE]);
  });

  it("дубль і неповна лекція разом, коли практичні заповнені", () => {
    expect(
      reasons({
        groups: [group("g1", ["p1", "lec"]), group("g2", ["p2", "lec"])],
        lessons: [
          lesson("p1", "PRACTICE", ["UNRESOLVED_DUPLICATE"]),
          lesson("p2", "PRACTICE", ["UNRESOLVED_DUPLICATE"]),
          lesson("lec", "LECTURE", ["MISSING_WEEKS"]),
        ],
        duplicates: ["g1", "g2"],
      }),
    ).toEqual([DUPLICATE, LECTURE]);
  });

  it("практичне заняття без тижнів чи часу", () => {
    expect(reasons({ groups: [group("g1", ["p1"])], lessons: [lesson("p1", "PRACTICE", ["MISSING_TIME"])] })).toEqual([
      PRACTICE,
    ]);
  });

  it("дубль не робить практичне заняття «неповним»", () => {
    expect(
      reasons({
        groups: [group("g1", ["p1"])],
        lessons: [lesson("p1", "PRACTICE", ["UNRESOLVED_DUPLICATE"])],
        duplicates: ["g1"],
      }),
    ).not.toContain(PRACTICE);
  });

  it("запасна причина, коли в даних жодної з названих не видно", () => {
    expect(reasons({ groups: [group("g1", [])], lessons: [] })).toEqual([OTHER]);
  });

  it("враховує лише групи, які не підтвердилися, і не повторює причини", () => {
    const groups = [group("g1", ["p1"]), group("g2", ["p2"]), group("g3", ["p3"])];
    const lessons = [
      lesson("p1", "PRACTICE", ["MISSING_TIME"]),
      lesson("p2", "PRACTICE", ["MISSING_TIME"]),
      lesson("p3", "PRACTICE", ["UNRESOLVED_DUPLICATE"]),
    ];
    expect(reasons({ groups, lessons, skipped: ["g1", "g2"] })).toEqual([PRACTICE]);
  });

  it("порядок причин сталий: дубль, практичні, лекція", () => {
    expect(
      reasons({
        groups: [group("g1", ["p1", "lec"])],
        lessons: [lesson("p1", "PRACTICE", ["MISSING_WEEKS"]), lesson("lec", "LECTURE", ["MISSING_WEEKS"])],
        duplicates: ["g1"],
      }),
    ).toEqual([DUPLICATE, PRACTICE, LECTURE]);
  });
});

describe("notConfirmedMessage", () => {
  it("повідомлення з кількістю й причинами", () => {
    expect(notConfirmedMessage(2, [DUPLICATE, LECTURE])).toBe(
      "Не підтверджено: 2. Причини: нерозв’язаний дубль групи; спільна лекція має неповні дані.",
    );
  });

  it("без причин — лише кількість", () => {
    expect(notConfirmedMessage(1, [])).toBe("Не підтверджено: 1.");
  });
});
