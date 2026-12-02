import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, FileDTO, GroupDTO, LessonDTO } from "../api";
import DisciplineDetail from "./DisciplineDetail";

// Рендер у рядок (середовище node): початковий стан згортання картки дисципліни на /check (фільтр «Потребують дій»).
// Згорнуто не означає приховано в даних: тіло лишається в DOM з атрибутом `hidden` (AGENTS.md §6: дані не ховаємо).

const provenance = { sources: [], addedManually: false, manuallyEditedFields: [] };
const discipline = {
  id: "d1",
  name: "Алгоритми та структури даних",
  type: "MANDATORY",
  semester: "AUTUMN",
  status: "CONFIRMED",
  dataComplete: true,
  provenance,
} as unknown as DisciplineDTO;
const groups = [
  { id: "g1", disciplineId: "d1", name: "1", status: "COMPLETE", lessonIds: ["l1"], provenance },
  { id: "g2", disciplineId: "d1", name: "2", status: "COMPLETE", lessonIds: [], provenance },
] as unknown as GroupDTO[];
const lessons = [
  {
    id: "l1",
    disciplineId: "d1",
    type: "PRACTICE",
    groupIds: ["g1"],
    day: 2,
    startTime: "10:00",
    endTime: "11:20",
    weeks: [1, 2],
    room: null,
    teacher: null,
    calendarPlacement: { status: "PLACEABLE", reasons: [] },
    provenance,
  },
] as unknown as LessonDTO[];

function render(collapsedByDefault?: boolean): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline}
        groups={groups}
        lessons={lessons}
        candidates={[]}
        courses={[]}
        files={[] as FileDTO[]}
        unresolved={[]}
        revision={1}
        weekLimit={14}
        collapsedByDefault={collapsedByDefault}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("DisciplineCard: згортання", () => {
  it("за замовчуванням розгорнута: aria-expanded=true, тіло не приховано, кількості груп у підзаголовку немає", () => {
    const html = render();
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="discipline-d1-body"');
    expect(html).not.toMatch(/id="discipline-d1-body"[^>]*hidden/);
    expect(html).not.toContain("груп: 2");
  });

  it("collapsedByDefault: aria-expanded=false, тіло hidden, у підзаголовку — кількість груп", () => {
    const html = render(true);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/id="discipline-d1-body"[^>]*hidden/);
    expect(html).toContain("груп: 2");
    expect(html).toContain("Розгорнути дисципліну: Алгоритми та структури даних");
  });

  it("згорнута картка не прибирає дані: групи й заняття лишаються в DOM, а заголовок зі станом видно", () => {
    const html = render(true);
    expect(html).toContain("Група 1");
    expect(html).toContain("Група 2");
    expect(html).toContain("Алгоритми та структури даних");
    expect(html).toContain("Підтверджено");
  });
});
