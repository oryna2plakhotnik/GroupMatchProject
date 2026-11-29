import { describe, expect, it } from "vitest";
import { layoutClusters, layoutDay } from "./calendarLayout";

const ev = (id: string, startTime: string, endTime: string) => ({ id, startTime, endTime });
const byId = (events: ReturnType<typeof ev>[]) => Object.fromEntries(layoutDay(events).map((p) => [p.event.id, p]));

describe("layoutDay: крайові випадки", () => {
  it("повністю вкладена подія отримує окрему смугу", () => {
    const p = byId([ev("outer", "09:00", "12:00"), ev("inner", "10:00", "11:00")]);
    expect(p.outer.lane).not.toBe(p.inner.lane);
    expect(p.outer.laneCount).toBe(2);
    expect(p.inner.laneCount).toBe(2);
  });

  it("часткове перетинання", () => {
    const p = byId([ev("a", "10:00", "11:20"), ev("b", "11:00", "12:20")]);
    expect(p.a.lane).not.toBe(p.b.lane);
    expect(p.a.laneCount).toBe(2);
  });

  it("чотири одночасні події — чотири смуги", () => {
    const events = ["a", "b", "c", "d"].map((id) => ev(id, "10:00", "11:20"));
    const placed = layoutDay(events);
    expect(new Set(placed.map((p) => p.lane)).size).toBe(4);
    expect(placed.every((p) => p.laneCount === 4)).toBe(true);
  });

  it("події без перекриття — по одній смузі й окремі кластери", () => {
    const events = [ev("a", "08:30", "09:50"), ev("b", "10:00", "11:20"), ev("c", "11:40", "13:00")];
    expect(layoutDay(events).every((p) => p.lane === 0 && p.laneCount === 1)).toBe(true);
    expect(layoutClusters(events)).toHaveLength(3);
  });

  it("подія наприкінці дня", () => {
    const p = byId([ev("late", "22:00", "23:59"), ev("late2", "23:00", "23:59")]);
    expect(p.late.laneCount).toBe(2);
    expect(p.late.lane).not.toBe(p.late2.lane);
  });

  it("довга подія з'єднує кластер із подіями, що не перетинаються між собою", () => {
    const p = byId([ev("long", "09:00", "14:00"), ev("a", "09:30", "10:30"), ev("b", "11:00", "12:00")]);
    expect(p.long.laneCount).toBe(2);
    expect(p.a.lane).toBe(p.b.lane);
  });

  it("результат не залежить від порядку входу (усі перестановки)", () => {
    const events = [ev("a", "10:00", "11:20"), ev("b", "10:30", "11:50"), ev("c", "11:00", "12:00"), ev("d", "13:00", "14:00")];
    const permutations = <T,>(xs: T[]): T[][] =>
      xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
    const expected = layoutDay(events);
    for (const perm of permutations(events)) expect(layoutDay(perm)).toEqual(expected);
  });

  it("події з однаковим часом упорядковуються за id", () => {
    const placed = layoutDay([ev("b", "10:00", "11:00"), ev("a", "10:00", "11:00")]);
    expect(placed.map((p) => [p.event.id, p.lane])).toEqual([["a", 0], ["b", 1]]);
  });
});
