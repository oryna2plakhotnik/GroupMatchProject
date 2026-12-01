import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import LessonForm from "./LessonForm";

// Режим редагування заняття (8.3): початкові значення із заняття, без аудиторії й викладача (їх PATCH не змінює).

const groups = [{ id: "g1", name: "1" }, { id: "g2", name: "2" }] as unknown as GroupDTO[];
const lesson = {
  id: "l1",
  disciplineId: "d1",
  type: "PRACTICE",
  day: 3,
  startTime: "10:00",
  endTime: "11:20",
  weeks: [1, 2, 3, 5],
  groupIds: ["g2"],
  room: "101",
  teacher: "Іваненко І.",
} as unknown as LessonDTO;

const render = (extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <LessonForm disciplineId="d1" groups={groups} revision={1} weekLimit={14} onChanged={() => {}} lesson={lesson} {...extra} />
    </QueryClientProvider>,
  );

describe("LessonForm: режим редагування", () => {
  it("заголовок і кнопка редагування, а не додавання", () => {
    const html = render();
    expect(html).toContain("Змінити заняття");
    expect(html).toContain("Зберегти зміни");
    expect(html).not.toContain("Додати заняття вручну");
  });

  it("початкові значення беруться із заняття", () => {
    const html = render();
    expect(html).toContain('value="10:00"');
    expect(html).toContain('value="11:20"');
    expect(html).toContain('value="1-3,5"');
    expect(html).toContain("Середа");
  });

  it("група заняття відмічена, інша — ні", () => {
    const html = render();
    expect(html.match(/checked=""/g)?.length).toBe(1);
  });

  it("поля аудиторії й викладача немає", () => {
    const html = render();
    expect(html).not.toContain("Аудиторія");
    expect(html).not.toContain("Викладач");
  });

  it("є кнопка «Скасувати», тип заняття не перемикається", () => {
    const html = render();
    expect(html).toContain("Скасувати");
    expect(html).not.toContain('role="radiogroup"');
  });

  it("режим додавання не змінився: є аудиторія й викладач", () => {
    const html = render({ lesson: undefined });
    expect(html).toContain("Аудиторія");
    expect(html).toContain("Додати заняття");
  });
});
