import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import { groupName as analysisGroupName } from "./analysisView";
import { groupName as calendarGroupName, type CalendarContext } from "./calendarView";
import { groupTitle, lessonWhat } from "./disciplineCardView";
import { groupLabel } from "./groupLabel";

// Групи з однаковою назвою сервер розрізняє в `displayName` («1 (Розклад 2)»); `name` лишається назвою з файлу.

const group = (id: string, name: string, displayName?: string) => ({ id, name, displayName }) as unknown as GroupDTO;
const a = group("a", "1", "1 (Розклад 1)");
const b = group("b", "1", "1 (Розклад 2)");

describe("groupLabel", () => {
  it("повертає назву для показу з відповіді сервера", () => {
    expect(groupLabel(b)).toBe("1 (Розклад 2)");
  });

  it("без displayName (старі дані чи фікстури) показує назву групи", () => {
    expect(groupLabel(group("c", "А1"))).toBe("А1");
    expect(groupLabel(group("c", "А1", ""))).toBe("А1");
  });
});

describe("підписи груп з помітками", () => {
  it("groupTitle додає «Гр.» і до номера з приміткою", () => {
    expect(groupTitle("1")).toBe("Гр. 1");
    expect(groupTitle("1 (Розклад 2)")).toBe("Гр. 1 (Розклад 2)");
    expect(groupTitle("А1")).toBe("А1");
    expect(groupTitle("А1 (Розклад 2)")).toBe("А1 (Розклад 2)");
  });

  it("результат і календар називають групи за displayName", () => {
    const catalog = { disciplines: [], groups: [a, b] };
    expect(analysisGroupName(catalog, "b")).toBe("1 (Розклад 2)");
    expect(calendarGroupName({ groups: [a, b] } as unknown as CalendarContext, "a")).toBe("1 (Розклад 1)");
  });

  it("підпис заняття в картці дисципліни розрізняє групи з однаковою назвою", () => {
    const lesson = (groupId: string) => ({ type: "PRACTICE", groupIds: [groupId] }) as unknown as LessonDTO;
    const catalog = { groups: [a, b] } as unknown as Parameters<typeof lessonWhat>[1];
    expect(lessonWhat(lesson("a"), catalog)).toBe("гр. 1 (Розклад 1)");
    expect(lessonWhat(lesson("b"), catalog)).toBe("гр. 1 (Розклад 2)");
  });
});
