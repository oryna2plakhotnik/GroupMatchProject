import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, GroupDTO, LessonDTO } from "../api";
import { DirtyFormsProvider } from "./DirtyFormsProvider";
import DisciplineDetail from "./DisciplineDetail";

// Ручне додавання й редагування заняття відкриваються в модальних вікнах (E6). Поки вікна закриті, форм у розмітці
// немає. Кнопка-відкривач має id: на неї повертається фокус, коли тригер групи чи заняття зник після видалення.

const provenance = { sources: [], addedManually: false, manuallyEditedFields: [] };
const discipline = {
  id: "d1",
  name: "Алгебра",
  type: "MANDATORY",
  semester: "AUTUMN",
  status: "CONFIRMED",
  dataComplete: false,
  provenance,
} as unknown as DisciplineDTO;
const group = { id: "g1", disciplineId: "d1", name: "1", status: "UNCHECKED_MISSING_DATA", lessonIds: ["p1"], provenance } as unknown as GroupDTO;
const lesson = {
  id: "p1",
  disciplineId: "d1",
  type: "PRACTICE",
  groupIds: ["g1"],
  day: 2,
  startTime: "10:00",
  endTime: "11:20",
  weeks: [1],
  room: null,
  teacher: null,
  calendarPlacement: { status: "PLACEABLE", reasons: [] },
  provenance,
} as unknown as LessonDTO;

const html = renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <DirtyFormsProvider>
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
        sessionSemester="AUTUMN"
        onChanged={() => {}}
      />
    </DirtyFormsProvider>
  </QueryClientProvider>,
);

describe("DisciplineDetail: модальні вікна заняття", () => {
  it("кнопка ручного додавання відкриває діалог і має id для повернення фокуса", () => {
    expect(html).toMatch(/<button[^>]*id="add-lesson-d1"[^>]*aria-haspopup="dialog"|<button[^>]*aria-haspopup="dialog"[^>]*id="add-lesson-d1"/);
    expect(html).toContain(">Додати групу або заняття вручну<");
  });

  it("поки вікна закриті, форми заняття в розмітці немає", () => {
    expect(html).not.toContain('placeholder="ГГ:ХХ"');
    expect(html).not.toContain("Зберегти зміни");
  });

  it("інлайн-форми редагування під заняттям більше немає: меню заняття лишається єдиною дією", () => {
    expect(html).toContain('aria-label="Дії із заняттям: практичне, Вт 10:00"');
    expect(html).not.toContain("<form");
  });
});
