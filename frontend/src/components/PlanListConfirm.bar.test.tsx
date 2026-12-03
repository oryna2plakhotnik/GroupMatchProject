import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { InputDTO } from "../api";
import PlanListConfirm, { PlanListConfirmButton, usePlanListConfirm } from "./PlanListConfirm";

// Підтвердження переліку розділено: кнопка (для картки прогресу) і блок прогалин та підсумку (для картки). Їх об'єднує
// один контролер, тож підсумок підтвердження видно там, де його не натискали. Стан «підтверджено» береться з даних
// сервера (`planListConfirmed`), а не з локального стану: сервер скидає його після змін складу дисциплін.

const data = {
  planListConfirmed: false,
  disciplines: [{ id: "d1", name: "Бази даних" }],
  groups: [],
  files: [],
  issues: [
    { code: "MISSING_SCHEDULE", disciplineId: "d1", groupId: null, recordId: null, message: "Немає даних розкладу." },
    { code: "INCOMPLETE_GROUP", disciplineId: "d1", groupId: null, recordId: null, message: "Група без часу." },
    {
      code: "DISCIPLINE_PERIOD_UNCONFIRMED",
      disciplineId: "d1",
      groupId: null,
      recordId: null,
      message: "Семестр не визначено.",
    },
    { code: "UNRESOLVED_MEMBERSHIP", disciplineId: "d1", groupId: null, recordId: null, message: "Належність не визначено." },
  ],
} as unknown as InputDTO;

function Button({ confirmed }: { confirmed: boolean }) {
  const controller = usePlanListConfirm(1, () => {});
  return <PlanListConfirmButton controller={controller} planListConfirmed={confirmed} periodUnconfirmed={false} />;
}
const render = (node: React.ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

describe("PlanListConfirmButton", () => {
  it("перелік не підтверджено — дія «Підтвердити перелік дисциплін»", () => {
    const html = render(<Button confirmed={false} />);
    expect(html).toContain("Підтвердити перелік дисциплін");
    expect(html).toContain("<button");
  });

  it("перелік підтверджено — лише статус «Перелік дисциплін підтверджено» без кнопки", () => {
    const html = render(<Button confirmed />);
    expect(html).toContain("Перелік дисциплін підтверджено");
    expect(html).not.toContain("Підтвердити перелік дисциплін");
    expect(html).not.toContain("<button");
  });

  it("невизначений семестр дисципліни: пояснення, чому підтвердити не можна", () => {
    function WithPeriod() {
      const controller = usePlanListConfirm(1, () => {});
      return <PlanListConfirmButton controller={controller} planListConfirmed={false} periodUnconfirmed />;
    }
    expect(render(<WithPeriod />)).toContain("Спершу вкажіть семестр");
  });
});

describe("PlanListConfirm без кнопки (hideAction)", () => {
  function Gaps() {
    const controller = usePlanListConfirm(1, () => {});
    return <PlanListConfirm data={data} revision={1} onChanged={() => {}} controller={controller} hideAction />;
  }

  it("не дублює те, що вже є на сторінці: дисципліни без даних, неперевірені групи, кнопку підтвердження", () => {
    const html = render(<Gaps />);
    expect(html).not.toContain("Дисципліни без даних");
    expect(html).not.toContain("Немає даних розкладу.");
    expect(html).not.toContain("Група без часу.");
    expect(html).not.toContain("Підтвердити перелік дисциплін");
  });

  it("лишає те, чого немає в інших місцях: невизначений семестр і решту прогалин", () => {
    const html = render(<Gaps />);
    expect(html).toContain("Не визначено семестр");
    expect(html).toContain("Бази даних: Семестр не визначено.");
    expect(html).toContain("Інше");
    expect(html).toContain("Бази даних: Належність не визначено.");
  });

  it("живий регіон підсумку лишається", () => {
    expect(render(<Gaps />)).toContain('role="status"');
  });
});
