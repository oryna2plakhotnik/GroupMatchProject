import { describe, expect, it } from "vitest";
import { CONFIRM_LABELS, ISSUE_GROUP_LABELS } from "./labels";

// Блок підтвердження переліку показує лише «Не визначено семестр» та «Інше» (решта вже є в списку дисциплін і
// нижній панелі), тому зайвих підписів і підказки про частковий аналіз (вона є в нижній панелі) у словниках немає.
describe("labels: без невикористаних підписів блоку прогалин", () => {
  it("ISSUE_GROUP_LABELS містить лише періоди й «Інше»", () => {
    expect(Object.keys(ISSUE_GROUP_LABELS).sort()).toEqual(["other", "periodUnconfirmed"]);
  });

  it("CONFIRM_LABELS не містить повторної підказки про частковий аналіз", () => {
    expect(Object.keys(CONFIRM_LABELS)).not.toContain("partial");
  });
});
