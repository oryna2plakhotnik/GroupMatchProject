import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, ScheduleCourseDTO } from "../api";
import DisciplineDetail from "./DisciplineDetail";

// Ручний вибір відповідника доступний лише для дисциплін без підтвердженого відповідника й за наявності розкладів.

const provenance = { sources: [], addedManually: false, manuallyEditedFields: [] };
const courses: ScheduleCourseDTO[] = [{ id: "c1", fileId: "f1", name: "Курс", location: "рядок 1" }];
const render = (status: string, withCourses = true) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={
          {
            id: "d1",
            name: "Алгебра",
            type: "MANDATORY",
            semester: "AUTUMN",
            status,
            dataComplete: false,
            provenance,
          } as unknown as DisciplineDTO
        }
        groups={[]}
        lessons={[]}
        candidates={[]}
        courses={withCourses ? courses : []}
        files={[]}
        unresolved={[]}
        revision={1}
        weekLimit={14}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );

describe("DisciplineDetail: «Обрати відповідник вручну»", () => {
  it.each(["NOT_FOUND_IN_SCHEDULE", "NEEDS_MATCHING_CONFIRMATION"])("%s із розкладами — є", (status) => {
    expect(render(status)).toContain("Обрати відповідник вручну");
  });

  it("розкладів немає — немає", () => {
    expect(render("NOT_FOUND_IN_SCHEDULE", false)).not.toContain("Обрати відповідник вручну");
  });

  it.each(["CONFIRMED", "NO_SCHEDULED_CLASSES"])("%s — немає (зміна підтвердженого поза PR1)", (status) => {
    expect(render(status)).not.toContain("Обрати відповідник вручну");
  });
});
