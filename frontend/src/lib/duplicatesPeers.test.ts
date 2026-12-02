import { describe, expect, it } from "vitest";
import type { GroupDTO } from "../api";
import { duplicateClusters, withClusterPeers } from "./duplicates";

const group = (id: string, name: string, imported = true) =>
  ({ id, name, provenance: { sources: imported ? [{ fileId: `f-${id}` }] : [] } }) as unknown as GroupDTO;

describe("withClusterPeers", () => {
  it("додає раніше вирішені групи кластера, коли нова група знову позначена дублем", () => {
    const groups = [group("a", "1"), group("b", "1"), group("c", "1"), group("d", "1")];
    const ids = withClusterPeers(groups, new Set(["d"]));
    expect([...ids].sort()).toEqual(["a", "b", "c", "d"]);
    expect(duplicateClusters(groups, ids)).toEqual([{ name: "1", groupIds: ["a", "b", "c", "d"] }]);
  });

  it("не чіпає групи з іншою назвою й ручні групи (без джерел)", () => {
    const groups = [group("a", "1"), group("b", "1"), group("m", "1", false), group("x", "2")];
    expect([...withClusterPeers(groups, new Set(["a"]))].sort()).toEqual(["a", "b"]);
  });

  it("без позначених дублів нічого не додає", () => {
    expect(withClusterPeers([group("a", "1"), group("b", "1")], new Set()).size).toBe(0);
  });
});
