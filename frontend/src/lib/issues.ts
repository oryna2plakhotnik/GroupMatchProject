import type { InputIssue } from "../api";

export interface GroupedIssues {
  missingSchedule: InputIssue[];
  incompleteGroup: InputIssue[];
  periodUnconfirmed: InputIssue[];
  other: InputIssue[];
}

/** Лише розкладає серверні issues за кодом; нічого не обчислює (епік 2 §6.4). Невідомий код іде в `other`. */
export function groupIssues(issues: InputIssue[]): GroupedIssues {
  const result: GroupedIssues = { missingSchedule: [], incompleteGroup: [], periodUnconfirmed: [], other: [] };
  for (const issue of issues) {
    if (issue.code === "MISSING_SCHEDULE") result.missingSchedule.push(issue);
    else if (issue.code === "INCOMPLETE_GROUP") result.incompleteGroup.push(issue);
    else if (issue.code === "DISCIPLINE_PERIOD_UNCONFIRMED") result.periodUnconfirmed.push(issue);
    else result.other.push(issue);
  }
  return result;
}
