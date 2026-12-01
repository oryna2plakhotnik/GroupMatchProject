import { describe, expect, it } from "vitest";
import type { GroupDTO } from "../api";
import { duplicateClusters } from "./duplicates";

const group = (id: string, name: string) => ({ id, name }) as unknown as GroupDTO;

describe("duplicateClusters", () => {
  it("групує позначені дублі за назвою", () => {
    const groups = [group("a", "1"), group("b", "1"), group("c", "2"), group("d", "2")];
    expect(duplicateClusters(groups, new Set(["a", "b", "c", "d"]))).toEqual([
      { name: "1", groupIds: ["a", "b"] },
      { name: "2", groupIds: ["c", "d"] },
    ]);
  });

  it("не показує групи, яких сервер не позначив дублем, і поодинокі записи", () => {
    const groups = [group("a", "1"), group("b", "1"), group("c", "1")];
    expect(duplicateClusters(groups, new Set(["a"]))).toEqual([]);
    expect(duplicateClusters(groups, new Set())).toEqual([]);
  });
});
