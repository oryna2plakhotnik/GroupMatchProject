import { describe, expect, it } from "vitest";
import type { LessonDTO } from "../api";
import { groupDeleteImpact, missingGroupIds } from "./corrections";

const lesson = (id: string, type: "PRACTICE" | "LECTURE", groupIds: string[]) =>
  ({ id, type, groupIds }) as unknown as LessonDTO;

describe("groupDeleteImpact (що зникне разом із групою; api.md DELETE /groups)", () => {
  const lessons = [
    lesson("p1", "PRACTICE", ["g1"]),
    lesson("p2", "PRACTICE", ["g1", "g2"]),
    lesson("p3", "PRACTICE", ["g2"]),
    lesson("lec", "LECTURE", ["g1", "g2"]),
  ];

  it("практичне лише цієї групи видаляється разом із нею", () => {
    expect(groupDeleteImpact("g1", lessons).removedLessons.map((l) => l.id)).toEqual(["p1"]);
  });

  it("практичне, спільне з іншою групою, лишається; спільна лекція не видаляється", () => {
    const impact = groupDeleteImpact("g1", lessons);
    expect(impact.keptLessons.map((l) => l.id)).toEqual(["p2"]);
    expect(impact.sharedLectures.map((l) => l.id)).toEqual(["lec"]);
  });

  it("заняття інших груп не зачіпаються", () => {
    const impact = groupDeleteImpact("g1", lessons);
    const touched = [...impact.removedLessons, ...impact.keptLessons, ...impact.sharedLectures].map((l) => l.id);
    expect(touched).not.toContain("p3");
  });
});

describe("missingGroupIds (вибрані групи, яких уже немає в картці)", () => {
  it("повертає лише відсутні", () => {
    expect(missingGroupIds(["a", "b"], [{ id: "a" }])).toEqual(["b"]);
  });
  it("порожній, якщо всі наявні", () => {
    expect(missingGroupIds(["a"], [{ id: "a" }])).toEqual([]);
  });
});
