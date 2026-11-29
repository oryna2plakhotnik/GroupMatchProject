import { describe, expect, it } from "vitest";
import { layoutClusters, layoutDay, toMinutes, type TimedEvent } from "../../lib/calendarLayout";

// Рев'ю PR #181 (P2): кластеризація порівнюється з еталоном (зв'язні компоненти графа перетинів) на наборах подій,
// зокрема з довгою подією, що з'єднує кілька коротких, і на всіх перестановках входу.
const ev = (id: string, s: string, e: string): TimedEvent => ({ id, startTime: s, endTime: e });
const overlap = (a: TimedEvent, b: TimedEvent) =>
  toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);

/** Еталон: зв'язні компоненти графа «події перетинаються в часі». Повертає відсортовані списки id. */
function referenceClusters(events: TimedEvent[]): string[][] {
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const start of events) {
    if (seen.has(start.id)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start.id);
    while (stack.length > 0) {
      const cur = stack.pop() as TimedEvent;
      comp.push(cur.id);
      for (const other of events) {
        if (!seen.has(other.id) && overlap(cur, other)) {
          seen.add(other.id);
          stack.push(other);
        }
      }
    }
    out.push(comp.sort());
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

const permutations = <T,>(xs: T[]): T[][] =>
  xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));

const SETS: Record<string, TimedEvent[]> = {
  "довга подія з'єднує два кластери": [
    ev("long", "08:00", "12:00"),
    ev("a", "08:30", "09:30"),
    ev("b", "11:00", "11:30"),
    ev("c", "12:00", "13:00"),
  ],
  "ланцюжок часткових перетинів": [ev("a", "08:00", "09:00"), ev("b", "08:50", "10:00"), ev("c", "09:50", "11:00"), ev("d", "11:00", "12:00")],
  "вкладені й однакові": [ev("a", "09:00", "11:00"), ev("b", "09:30", "10:00"), ev("c", "09:30", "10:00"), ev("d", "10:00", "10:30")],
  "суміжні й роз'єднані": [ev("a", "08:00", "09:00"), ev("b", "09:00", "10:00"), ev("c", "12:00", "13:00")],
};

describe("layoutClusters: еталонна кластеризація й смуги", () => {
  for (const [name, events] of Object.entries(SETS)) {
    describe(name, () => {
      it("кластери збігаються з еталоном для кожної перестановки входу", () => {
        const expected = referenceClusters(events);
        for (const perm of permutations(events)) {
          const got = layoutClusters(perm)
            .map((c) => c.map((p) => p.event.id).sort())
            .sort((a, b) => a[0].localeCompare(b[0]));
          expect(got).toEqual(expected);
        }
      });

      it("події, що перетинаються, мають різні смуги, а laneCount однаковий у кластері", () => {
        for (const cluster of layoutClusters(events)) {
          const count = new Set(cluster.map((p) => p.laneCount));
          expect(count.size).toBe(1);
          for (const a of cluster) {
            expect(a.lane).toBeLessThan(a.laneCount);
            for (const b of cluster) if (a !== b && overlap(a.event, b.event)) expect(a.lane).not.toBe(b.lane);
          }
        }
      });

      it("розкладка детермінована: усі перестановки дають ті самі смуги для кожної події", () => {
        const base = new Map(layoutDay(events).map((p) => [p.event.id, p.lane]));
        for (const perm of permutations(events)) {
          for (const p of layoutDay(perm)) expect(p.lane).toBe(base.get(p.event.id));
        }
      });
    });
  }
});
