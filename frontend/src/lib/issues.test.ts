import { describe, expect, it } from "vitest";
import type { InputIssue } from "../api";
import { groupIssues } from "./issues";

const issue = (code: string): InputIssue =>
  ({ code, disciplineId: "d1", groupId: null, recordId: null, message: `м ${code}` }) as InputIssue;

describe("groupIssues", () => {
  it("порожній список дає порожні групи", () => {
    expect(groupIssues([])).toEqual({ missingSchedule: [], incompleteGroup: [], periodUnconfirmed: [], other: [] });
  });

  it("розкладає issues за кодом, зберігаючи серверні повідомлення", () => {
    const grouped = groupIssues([
      issue("MISSING_SCHEDULE"),
      issue("INCOMPLETE_GROUP"),
      issue("DISCIPLINE_PERIOD_UNCONFIRMED"),
    ]);
    expect(grouped.missingSchedule.map((i) => i.message)).toEqual(["м MISSING_SCHEDULE"]);
    expect(grouped.incompleteGroup).toHaveLength(1);
    expect(grouped.periodUnconfirmed).toHaveLength(1);
    expect(grouped.other).toEqual([]);
  });

  it("інші коди (з'являться в Епіку 4) потрапляють в other і не губляться", () => {
    const grouped = groupIssues([issue("MAPPING_UNCONFIRMED"), issue("MISSING_SCHEDULE"), issue("MAPPING_UNCONFIRMED")]);
    expect(grouped.other).toHaveLength(2);
    expect(grouped.missingSchedule).toHaveLength(1);
  });
});
