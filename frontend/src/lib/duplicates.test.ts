import { describe, expect, it } from "vitest";
import type { GroupDTO } from "../api";
import { duplicateClusters, duplicateDecisionRequest, mergedGroupCluster, recordIds } from "./duplicates";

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

describe("duplicateDecisionRequest", () => {
  it("надсилає рішення для всіх груп кластера як GROUP", () => {
    const cluster = { name: "1", groupIds: ["a", "b", "c"] };
    expect(duplicateDecisionRequest(cluster, "MERGE_SAME")).toEqual({
      recordType: "GROUP",
      recordIds: ["a", "b", "c"],
      decision: "MERGE_SAME",
    });
    expect(duplicateDecisionRequest(cluster, "KEEP_DISTINCT").decision).toBe("KEEP_DISTINCT");
  });
});

describe("mergedGroupCluster", () => {
  const withSources = (name: string, recordIds: string[]) =>
    ({
      id: "g",
      name,
      provenance: {
        sources: recordIds.map((sourceRecordId, i) => ({
          fileId: `f${i}`,
          generation: 1,
          sourceRecordId,
          location: "",
        })),
      },
    }) as unknown as GroupDTO;

  it("для обʼєднаної групи повертає записи всіх джерел, щоб їх можна було розʼєднати", () => {
    expect(mergedGroupCluster(withSources("1", ["a", "b", "c"]))).toEqual({ name: "1", groupIds: ["a", "b", "c"] });
  });

  it("для групи з одного джерела й ручної групи повертає null", () => {
    expect(mergedGroupCluster(withSources("1", ["a"]))).toBeNull();
    expect(mergedGroupCluster(withSources("1", []))).toBeNull();
  });
});

describe("duplicateClusters з обʼєднаною групою", () => {
  const record = (sourceRecordId: string) => ({
    fileId: `f-${sourceRecordId}`,
    generation: 1,
    sourceRecordId,
    location: "",
  });
  const group = (id: string, recordIds: string[]) =>
    ({ id, name: "1", provenance: { sources: recordIds.map(record) } }) as unknown as GroupDTO;

  it("рішення охоплює записи всіх файлів: обʼєднана група віддає id усіх своїх записів", () => {
    const groups = [group("a", ["a", "b"]), group("c", ["c"])];
    expect(duplicateClusters(groups, new Set(["a", "c"]))).toEqual([{ name: "1", groupIds: ["a", "b", "c"] }]);
  });
});

describe("recordIds: інваріант backend про джерела групи", () => {
  const withSources = (id: string, sourceRecordIds: string[]) =>
    ({
      id,
      name: "1",
      provenance: {
        sources: sourceRecordIds.map((sourceRecordId) => ({
          fileId: "f",
          generation: 1,
          sourceRecordId,
          location: "",
        })),
      },
    }) as unknown as GroupDTO;

  it("імпортована група має одне джерело й віддає власний id, ручна не має джерел і теж віддає власний id", () => {
    expect(recordIds(withSources("a", ["a"]))).toEqual(["a"]);
    expect(recordIds(withSources("m", []))).toEqual(["m"]);
  });

  it("лише обʼєднана група має кілька джерел: віддає id усіх своїх записів", () => {
    expect(recordIds(withSources("a", ["a", "b"]))).toEqual(["a", "b"]);
  });
});
