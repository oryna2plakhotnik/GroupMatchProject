import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError, type GroupDTO, type LessonDTO } from "../api";
import DeleteDialog from "./DeleteDialog";
import ErrorNote from "./ErrorNote";
import LessonForm from "./LessonForm";

// Друге рев'ю PR #191 (зауваження 4–6).
const wrap = (ui: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("порожня назва групи: відмову сервера видно студентові (зауваження 4)", () => {
  it("422 /name REQUIRED показується в ErrorNote", () => {
    const error = new ApiError("Некоректні дані", 422, "VALIDATION_FAILED", [
      { path: "/name", code: "REQUIRED", message: "Вкажіть назву групи." },
    ]);
    const html = renderToStaticMarkup(<ErrorNote error={error} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Вкажіть назву групи.");
  });
});

describe("наслідки видалення групи — обережне формулювання (зауваження 5)", () => {
  const groups = [{ id: "g1", name: "1" }] as unknown as GroupDTO[];
  const lessons = [{ id: "p1", type: "PRACTICE", groupIds: ["g1"] }] as unknown as LessonDTO[];
  it("діалог каже, що остаточні наслідки визначає сервер", () => {
    const html = wrap(
      <DeleteDialog target={{ kind: "group", groupId: "g1" }} groups={groups} lessons={lessons} revision={1} onChanged={() => {}} onClose={() => {}} />,
    );
    expect(html).toContain("Остаточні наслідки визначає сервер");
  });
});

describe("редагування заняття з невідомими полями: підказка «порожнє — не змінювати» (зауваження 6)", () => {
  const groups = [{ id: "g1", name: "1" }] as unknown as GroupDTO[];
  const lesson = (over: Record<string, unknown>) =>
    ({ id: "l1", disciplineId: "d1", type: "PRACTICE", day: 2, startTime: "10:00", endTime: "11:20", weeks: [1], groupIds: ["g1"], ...over }) as unknown as LessonDTO;
  const render = (l: LessonDTO) =>
    wrap(<LessonForm lesson={l} disciplineId="d1" groups={groups} revision={1} weekLimit={14} onChanged={() => {}} onDone={() => {}} />);

  it("невідомі тижні, день і час — підказка біля кожного такого поля", () => {
    const html = render(lesson({ day: null, startTime: null, endTime: null, weeks: null }));
    expect(html.match(/Невідомо\. Залиште порожнім, щоб не змінювати\./g)?.length).toBe(4);
  });

  it("усі значення відомі — підказок немає", () => {
    expect(render(lesson({}))).not.toContain("Залиште порожнім");
  });

  it("лише тижні невідомі — одна підказка", () => {
    expect(render(lesson({ weeks: null })).match(/Залиште порожнім/g)?.length).toBe(1);
  });
});
