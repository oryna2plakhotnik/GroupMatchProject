import { describe, expect, it } from "vitest";
import { existingGroupIds } from "./lessonGroups";

// Під час надсилання заняття в запит потрапляють лише групи, які ще є в картці дисципліни:
// щойно додана група може не встигнути з'явитись після оновлення, а стару могли видалити.

const groups = [{ id: "g1" }, { id: "g2" }, { id: "g3" }];

describe("existingGroupIds", () => {
  it("лишає вибрані групи, які є в переліку, у порядку вибору", () => {
    expect(existingGroupIds(["g3", "g1"], groups)).toEqual(["g3", "g1"]);
  });

  it("відкидає ідентифікатори груп, яких немає в переліку", () => {
    expect(existingGroupIds(["g1", "gone", "g2"], groups)).toEqual(["g1", "g2"]);
  });

  it("порожній вибір і порожній перелік дають порожній результат", () => {
    expect(existingGroupIds([], groups)).toEqual([]);
    expect(existingGroupIds(["g1"], [])).toEqual([]);
  });
});
