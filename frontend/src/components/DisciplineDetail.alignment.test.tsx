import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, GroupDTO, LessonDTO } from "../api";
import DisciplineDetail from "./DisciplineDetail";

// PR-A: усі елементи одного горизонтального рядка вирівняно по центру: заголовок групи (назва, статус, лічильник,
// кнопки, меню) і рядок заняття (текст і тригер меню). Регресія PR1: items-start і align-top зсували кнопку й меню.

const clean = { sources: [], addedManually: false, manuallyEditedFields: [] };
const discipline = {
  id: "d1",
  name: "Алгебра",
  type: "MANDATORY",
  semester: "AUTUMN",
  status: "NEEDS_CONFIRMATION",
  dataComplete: false,
  provenance: clean,
} as unknown as DisciplineDTO;
const lesson = {
  id: "p1",
  disciplineId: "d1",
  type: "PRACTICE",
  day: 2,
  startTime: "10:00",
  endTime: "11:20",
  weeks: [1],
  groupIds: ["g1"],
  room: null,
  teacher: null,
  calendarPlacement: { status: "PLACED", reasons: [] },
  provenance: clean,
} as unknown as LessonDTO;
const group = { id: "g1", name: "1", status: "INCOMPLETE", lessonIds: ["p1"], provenance: clean } as unknown as GroupDTO;

const html = renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <DisciplineDetail
      discipline={discipline}
      groups={[group]}
      lessons={[lesson]}
      candidates={[]}
      courses={[]}
      files={[]}
      unresolved={[]}
      revision={1}
      weekLimit={14}
      onChanged={() => {}}
    />
  </QueryClientProvider>,
);

describe("DisciplineDetail: вирівнювання рядків", () => {
  it("дії в заголовку групи (кнопка підтвердження й меню) центруються по вертикалі", () => {
    expect(html).toContain("ml-auto flex items-center gap-2");
    expect(html).not.toContain("ml-auto flex items-start");
  });

  it("обгортка кнопки підтвердження групи не має верхнього відступу (mt-*), що зсуває її відносно меню", () => {
    const wrapper = html.match(/<div class="([^"]*)"><button[^>]*aria-label="Підтвердити склад занять/);
    expect(wrapper).not.toBeNull();
    expect(wrapper![1]).not.toMatch(/(^|\s)-?mt-/);
  });

  it("рядок заняття вирівняно по центру, а не по верху", () => {
    const rows = html.match(/<tr class="[^"]*border-t[^"]*">/g) ?? [];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toContain("align-middle");
      expect(row).not.toContain("align-top");
    }
  });
});
