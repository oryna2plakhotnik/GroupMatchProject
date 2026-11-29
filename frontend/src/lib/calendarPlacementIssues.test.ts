import { describe, expect, it } from "vitest";
import { lesson } from "../dev/fixtures/analysis/builders";
import { lessonsForWeek, placementIssues } from "./calendarLayout";

const mk = (id: string, weeks: number[] | null) => lesson({ id, disciplineId: "d", groupIds: ["g"], weeks });

describe("placementIssues: PLACEABLE-заняття, які не можна показати в жодному тижні сітки", () => {
  it("weeks = null", () => {
    expect(placementIssues([mk("n", null)], 14).map((l) => l.id)).toEqual(["n"]);
  });

  it("порожній масив тижнів", () => {
    expect(placementIssues([mk("e", [])], 14).map((l) => l.id)).toEqual(["e"]);
  });

  it("усі тижні поза 1..effectiveWeekCount", () => {
    expect(placementIssues([mk("o", [15, 20])], 14).map((l) => l.id)).toEqual(["o"]);
    expect(placementIssues([mk("z", [0])], 14).map((l) => l.id)).toEqual(["z"]);
  });

  it("частково коректні тижні — заняття показується в коректних тижнях, у fallback не потрапляє", () => {
    const l = mk("p", [1, 2, 20]);
    expect(placementIssues([l], 14)).toEqual([]);
    expect(lessonsForWeek([l], 2).map((x) => x.id)).toEqual(["p"]);
  });

  it("коректне заняття не потрапляє у fallback", () => {
    expect(placementIssues([mk("ok", [1, 14])], 14)).toEqual([]);
  });

  it("межа діапазону залежить від effectiveWeekCount", () => {
    expect(placementIssues([mk("b", [10])], 8).map((l) => l.id)).toEqual(["b"]);
    expect(placementIssues([mk("b", [10])], 10)).toEqual([]);
  });

  it("PLACEABLE без дня чи часу — теж не губиться", () => {
    const noTime = lesson({ id: "t", disciplineId: "d", groupIds: ["g"], startTime: null, endTime: null });
    expect(placementIssues([noTime], 14).map((l) => l.id)).toEqual(["t"]);
  });

  it("UNPLACED-заняття не дублюються: їх уже показує секція за calendarPlacement.reasons", () => {
    const unplaced = lesson({ id: "u", disciplineId: "d", groupIds: ["g"], weeks: null, unplacedReasons: ["MISSING_WEEKS"] });
    expect(placementIssues([unplaced], 14)).toEqual([]);
  });

  it("жодне з таких занять не потрапляє в сітку жодного тижня", () => {
    const bad = [mk("n", null), mk("e", []), mk("o", [99])];
    for (let w = 1; w <= 14; w += 1) expect(lessonsForWeek(bad, w)).toEqual([]);
  });
});
