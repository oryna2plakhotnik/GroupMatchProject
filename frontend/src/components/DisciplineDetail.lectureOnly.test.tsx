import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, FileDTO, GroupDTO, LessonDTO, ProvenanceDTO } from "../api";
import { CONFIRM_LABELS } from "../lib/labels";
import DisciplineDetail from "./DisciplineDetail";

// Дисципліна з лекцією, але без груп (наприклад, вільного вибору з одним рядком «лекція»): шлях до повноти — «Немає
// планових занять». Кнопка має бути видимою в картці, а не лише в меню «⋯». Стани визначає backend; тут лише подання.

const prov: ProvenanceDTO = { sources: [], addedManually: false, manuallyEditedFields: [] };
const files = [{ id: "f1", filename: "Розклад 3.xlsx" }] as unknown as FileDTO[];

const lecture = {
  id: "l1",
  disciplineId: "d1",
  type: "LECTURE",
  groupIds: [],
  day: 6,
  startTime: "08:30",
  endTime: "09:50",
  weeks: [3, 4, 5, 6, 7, 8, 9, 10, 11],
  room: "1-310",
  teacher: "[ВИКЛАДАЧ 1]",
  calendarPlacement: { status: "PLACEABLE", reasons: [] },
  provenance: prov,
} as unknown as LessonDTO;

const group = (status: string): GroupDTO =>
  ({ id: "g1", disciplineId: "d1", name: "1", status, lessonIds: ["l1"], provenance: prov }) as unknown as GroupDTO;

const discipline = (over: Partial<DisciplineDTO> = {}): DisciplineDTO =>
  ({
    id: "d1",
    name: "Електроніка та цифрова електроніка",
    type: "ELECTIVE_FREE_CHOICE",
    semester: "AUTUMN",
    status: "CONFIRMED",
    dataComplete: false,
    provenance: prov,
    ...over,
  }) as DisciplineDTO;

function render(o: { discipline?: Partial<DisciplineDTO>; groups?: GroupDTO[]; lessons?: LessonDTO[] }): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline(o.discipline)}
        groups={o.groups ?? []}
        lessons={o.lessons ?? [lecture]}
        candidates={[]}
        courses={[]}
        files={files}
        unresolved={[]}
        revision={1}
        weekLimit={14}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );
}

const noClasses = (html: string) => html.match(/aria-label="Немає планових занять: [^"]*"/g) ?? [];

describe("Кнопка «Немає планових занять» у картці дисципліни", () => {
  it("є видимою для підтвердженої дисципліни з лекцією без груп", () => {
    const html = render({});
    expect(noClasses(html)).toEqual(['aria-label="Немає планових занять: Електроніка та цифрова електроніка"']);
  });

  it("пояснює, що лекцію враховано, а підтвердження даних дисципліни без практичних — це «Немає планових занять»", () => {
    const html = render({});
    expect(html).toContain(CONFIRM_LABELS.lectureOnlyHint);
    expect(CONFIRM_LABELS.lectureOnlyHint).toContain("Лекцію враховано");
    expect(CONFIRM_LABELS.lectureOnlyHint).toContain("Немає планових занять");
  });

  it("не показує пояснення, якщо в дисципліни є групи або вона вже позначена", () => {
    expect(render({ groups: [group("COMPLETE")] })).not.toContain(CONFIRM_LABELS.lectureOnlyHint);
    expect(render({ groups: [group("UNCHECKED_MISSING_DATA")] })).not.toContain(CONFIRM_LABELS.lectureOnlyHint);
    expect(render({ discipline: { status: "NO_SCHEDULED_CLASSES" } })).not.toContain(CONFIRM_LABELS.lectureOnlyHint);
  });

  it("не з'являється, якщо в дисципліни є підтверджена група (інакше один клік вилучив би її з розрахунку)", () => {
    const html = render({ groups: [group("COMPLETE")] });
    expect(noClasses(html)).toEqual([]);
  });

  it("не з'являється, якщо групи є, але не підтверджені: дія лишається в меню «⋯»", () => {
    const html = render({ groups: [group("UNCHECKED_MISSING_DATA")] });
    expect(noClasses(html)).toEqual([]);
  });

  it("не дублюється в порожній дисципліні (там своя панель з однією кнопкою)", () => {
    const html = render({ discipline: { status: "NOT_FOUND_IN_SCHEDULE" }, lessons: [] });
    expect(noClasses(html)).toHaveLength(1);
  });

  it("для вже позначеної дисципліни показує лише «Повернути регулярні заняття»", () => {
    const html = render({ discipline: { status: "NO_SCHEDULED_CLASSES" } });
    expect(noClasses(html)).toEqual([]);
    expect(html).toContain("Повернути регулярні заняття: Електроніка та цифрова електроніка");
  });
});
