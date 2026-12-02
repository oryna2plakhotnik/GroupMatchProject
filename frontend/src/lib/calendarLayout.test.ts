import { describe, expect, it } from "vitest";
import type { LessonDTO } from "../api";
import { lesson } from "../dev/fixtures/analysis/builders";
import { compatibleCatalog, partialCatalog } from "../dev/fixtures/analysis";
import { emptySlots, groupByDay, unplacedCount, weekForDiscipline, layoutDay, lessonsForWeek, timeAxis, toMinutes, visibleDays } from "./calendarLayout";

const ev = (id: string, startTime: string, endTime: string) => ({ id, startTime, endTime });

describe("toMinutes", () => {
  it("перетворює HH:mm на хвилини без Date/UTC", () => {
    expect(toMinutes("00:00")).toBe(0);
    expect(toMinutes("08:30")).toBe(510);
    expect(toMinutes("23:59")).toBe(1439);
  });
});

describe("layoutDay", () => {
  it("порожній день — порожній результат", () => {
    expect(layoutDay([])).toEqual([]);
  });

  it("одна подія — одна смуга", () => {
    const [p] = layoutDay([ev("a", "10:00", "11:20")]);
    expect(p).toMatchObject({ lane: 0, laneCount: 1 });
  });

  it("3 одночасні події дають 3 смуги", () => {
    const placed = layoutDay([ev("a", "10:00", "11:20"), ev("b", "10:00", "11:20"), ev("c", "10:30", "11:50")]);
    expect(placed.map((p) => p.lane).sort()).toEqual([0, 1, 2]);
    expect(placed.every((p) => p.laneCount === 3)).toBe(true);
  });

  it("суміжні події (кінець = початок) не перекриваються й дають одну смугу", () => {
    const placed = layoutDay([ev("a", "10:00", "11:20"), ev("b", "11:20", "12:40")]);
    expect(placed.map((p) => p.lane)).toEqual([0, 0]);
    expect(placed.every((p) => p.laneCount === 1)).toBe(true);
  });

  it("ланцюг перекриттів використовує вільну смугу повторно", () => {
    const placed = layoutDay([ev("a", "10:00", "11:00"), ev("b", "10:30", "12:00"), ev("c", "11:30", "12:30")]);
    const byId = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect(byId.a.lane).toBe(0);
    expect(byId.b.lane).toBe(1);
    expect(byId.c.lane).toBe(0);
    expect(placed.every((p) => p.laneCount === 2)).toBe(true);
  });

  it("незалежні кластери мають власну кількість смуг", () => {
    const placed = layoutDay([
      ev("a", "08:30", "09:50"),
      ev("b", "08:30", "09:50"),
      ev("c", "13:00", "14:20"),
    ]);
    const byId = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect(byId.a.laneCount).toBe(2);
    expect(byId.b.laneCount).toBe(2);
    expect(byId.c.laneCount).toBe(1);
  });

  it("результат детермінований і не залежить від порядку вхідних подій", () => {
    const a = ev("a", "10:00", "11:20");
    const b = ev("b", "10:30", "11:50");
    expect(layoutDay([a, b])).toEqual(layoutDay([b, a]));
  });

  it("не змінює вхідний масив", () => {
    const input = [ev("b", "11:00", "12:00"), ev("a", "10:00", "11:30")];
    const copy = structuredClone(input);
    layoutDay(input);
    expect(input).toEqual(copy);
  });
});

describe("lessonsForWeek", () => {
  const l = (over: Partial<Parameters<typeof lesson>[0]>) => lesson({ id: "x", disciplineId: "d", groupIds: ["g"], ...over });

  it("лишає лише PLACEABLE-заняття, чиї тижні містять обраний", () => {
    const lessons = [
      l({ id: "w1", weeks: [1, 2] }),
      l({ id: "w3", weeks: [3] }),
      l({ id: "unp", unplacedReasons: ["MISSING_TIME"], startTime: null, endTime: null }),
    ];
    expect(lessonsForWeek(lessons, 1).map((x) => x.id)).toEqual(["w1"]);
    expect(lessonsForWeek(lessons, 3).map((x) => x.id)).toEqual(["w3"]);
  });

  it("невідомі тижні не означають «щотижня»", () => {
    expect(lessonsForWeek([l({ id: "n", weeks: null })], 1)).toEqual([]);
  });

  it("спільна лекція з кількома groupIds — одна подія", () => {
    const shared = compatibleCatalog.lessons.filter((x) => x.id === "l-Г-лекція");
    expect(shared).toHaveLength(1);
    expect(lessonsForWeek(compatibleCatalog.lessons, 1).filter((x) => x.id === "l-Г-лекція")).toHaveLength(1);
  });

  it("UNPLACED-заняття з фікстури не потрапляють у сітку", () => {
    const unplaced = partialCatalog.lessons.filter((x) => x.calendarPlacement.status === "UNPLACED");
    expect(unplaced.length).toBeGreaterThan(0);
    const ids = new Set(lessonsForWeek(partialCatalog.lessons, 1).map((x) => x.id));
    for (const u of unplaced) expect(ids.has(u.id)).toBe(false);
  });
});

describe("visibleDays", () => {
  it("пн–пт показуються завжди", () => {
    expect(visibleDays([])).toEqual([1, 2, 3, 4, 5]);
  });

  it("сб додається лише за наявності PLACEABLE-заняття цього дня в будь-якому тижні", () => {
    expect(visibleDays([lesson({ id: "s", disciplineId: "d", groupIds: ["g"], day: 6, weeks: [9] })])).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("UNPLACED-заняття в суботу не відкриває суботу", () => {
    const unplaced = lesson({ id: "s", disciplineId: "d", groupIds: ["g"], day: 6, unplacedReasons: ["MISSING_TIME"] });
    expect(visibleDays([unplaced])).toEqual([1, 2, 3, 4, 5]);
  });

  it("нд додається разом із сб лише якщо є заняття в нд", () => {
    expect(visibleDays([lesson({ id: "s", disciplineId: "d", groupIds: ["g"], day: 7 })])).toEqual([1, 2, 3, 4, 5, 7]);
  });
});

describe("groupByDay", () => {
  it("групує заняття за днями", () => {
    const lessons: LessonDTO[] = [
      lesson({ id: "a", disciplineId: "d", groupIds: ["g"], day: 2 }),
      lesson({ id: "b", disciplineId: "d", groupIds: ["g"], day: 2, startTime: "12:00", endTime: "13:20" }),
      lesson({ id: "c", disciplineId: "d", groupIds: ["g"], day: 4 }),
    ];
    const byDay = groupByDay(lessons);
    expect(byDay.get(2)?.map((x) => x.id)).toEqual(["a", "b"]);
    expect(byDay.get(4)?.map((x) => x.id)).toEqual(["c"]);
    expect(byDay.get(1)).toBeUndefined();
  });
});

describe("timeAxis", () => {
  it("від найранішого початку до найпізнішого кінця", () => {
    const lessons = [
      lesson({ id: "a", disciplineId: "d", groupIds: ["g"], startTime: "10:00", endTime: "11:20" }),
      lesson({ id: "b", disciplineId: "d", groupIds: ["g"], day: 3, startTime: "08:30", endTime: "09:50" }),
      lesson({ id: "c", disciplineId: "d", groupIds: ["g"], day: 4, startTime: "16:40", endTime: "18:00" }),
    ];
    expect(timeAxis(lessons)).toEqual({ startMinutes: 510, endMinutes: 1080 });
  });

  it("без занять — null", () => {
    expect(timeAxis([])).toBeNull();
  });
});

describe("emptySlots", () => {
  it("клітинки рядка вирівнюються за найповнішою: де менше занять, там порожні місця для пунктирної рамки", () => {
    expect(emptySlots([0, 1, 2, 0, 1])).toEqual([2, 1, 0, 2, 1]);
  });

  it("рядок з однаковою кількістю занять порожніх місць не має", () => {
    expect(emptySlots([1, 1, 1])).toEqual([0, 0, 0]);
  });

  it("порожній рядок не дає від'ємних значень", () => {
    expect(emptySlots([])).toEqual([]);
    expect(emptySlots([0, 0])).toEqual([0, 0]);
  });
});

describe("unplacedCount", () => {
  const l = (id: string, over: Parameters<typeof lesson>[0]) => lesson({ ...over, id });
  const ok = l("ok", { id: "ok", disciplineId: "d", groupIds: ["g"], weeks: [1, 2] });

  it("розміщені заняття й відсутність записів — 0", () => {
    expect(unplacedCount([ok], 0, 14)).toBe(0);
  });

  it("рахує нерозміщені заняття, придатні-за-статусом без придатних тижнів і нерозібрані записи", () => {
    const unplaced = l("u", { id: "u", disciplineId: "d", groupIds: ["g"], unplacedReasons: ["MISSING_DAY"] });
    const badWeeks = l("w", { id: "w", disciplineId: "d", groupIds: ["g"], weeks: [30] });
    expect(unplacedCount([ok, unplaced, badWeeks], 2, 14)).toBe(4);
  });
});

describe("weekForDiscipline: тиждень, на який перекинути календар при виборі дисципліни", () => {
  const d = (id: string, weeks: number[] | null, disciplineId = "dA", extra: Parameters<typeof lesson>[0] extends infer T ? Partial<T> : never = {}) =>
    lesson({ id, disciplineId, groupIds: ["g"], weeks, ...extra });
  const starts7 = [d("a", [7, 8, 9, 10]), d("b", [9, 10, 11])];

  it("дисципліни немає в поточному тижні — перший тиждень, де вона зустрічається (7)", () => {
    expect(weekForDiscipline(starts7, "dA", 1, 15)).toBe(7);
  });

  it("у поточному тижні заняття дисципліни вже є — тиждень не змінюється", () => {
    expect(weekForDiscipline(starts7, "dA", 9, 15)).toBe(9);
  });

  it("тижні перераховані не підряд — береться найменший; чужі дисципліни не враховуються", () => {
    const lessons = [d("a", [12, 3, 8]), d("b", [1], "dB")];
    expect(weekForDiscipline(lessons, "dA", 1, 15)).toBe(3);
  });

  it("тижні поза 1..weekCount і нерозміщені заняття ігноруються", () => {
    const lessons = [d("a", [20, 30]), d("b", [5], "dA", { day: null })];
    expect(weekForDiscipline(lessons, "dA", 2, 15)).toBe(2);
  });

  it("заняття без тижнів (невідомо) тиждень не змінюють: невідомі тижні не означають «щотижня»", () => {
    expect(weekForDiscipline([d("a", null)], "dA", 4, 15)).toBe(4);
  });
});
