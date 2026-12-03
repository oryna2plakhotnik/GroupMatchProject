import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, FileDTO, GroupDTO, LessonDTO, ProvenanceDTO } from "../api";
import DisciplineDetail from "./DisciplineDetail";

// Шапка деталей дисципліни (Master-Detail, E3): два окремі чипи — стан зіставлення («Відповідник») і повнота даних
// («Повнота»), тип і джерело. Деталі показуються завжди, згортання карток немає. Стани визначає backend: тут лише подання.

const manualProvenance: ProvenanceDTO = { sources: [], addedManually: true, manuallyEditedFields: [] };
const noProvenance: ProvenanceDTO = { sources: [], addedManually: false, manuallyEditedFields: [] };
const imported = (...fileIds: string[]): ProvenanceDTO => ({
  sources: fileIds.map((fileId, i) => ({ fileId, generation: 1, sourceRecordId: `r${i}`, location: `рядок ${i + 1}` })),
  addedManually: false,
  manuallyEditedFields: [],
});

const files = [
  { id: "f1", filename: "Розклад 1.xlsx" },
  { id: "f2", filename: "Розклад 2.docx" },
] as unknown as FileDTO[];

function discipline(over: Partial<DisciplineDTO> = {}): DisciplineDTO {
  return {
    id: "d1",
    name: "Алгоритми та структури даних",
    type: "MANDATORY",
    semester: "AUTUMN",
    status: "CONFIRMED",
    dataComplete: false,
    provenance: noProvenance,
    ...over,
  } as DisciplineDTO;
}

const lesson = (id: string, provenance: ProvenanceDTO): LessonDTO =>
  ({
    id,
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
  }) as unknown as LessonDTO;

const group = (provenance: ProvenanceDTO = noProvenance): GroupDTO =>
  ({ id: "g1", disciplineId: "d1", name: "1", status: "UNCHECKED_MISSING_DATA", lessonIds: ["l1"], provenance }) as unknown as GroupDTO;

function render(over: { discipline?: Partial<DisciplineDTO>; groups?: GroupDTO[]; lessons?: LessonDTO[] } = {}): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline(over.discipline)}
        groups={over.groups ?? [group()]}
        lessons={over.lessons ?? [lesson("l1", noProvenance)]}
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

describe("DisciplineDetail: чип зіставлення «Відповідник»", () => {
  it("підтверджене зіставлення", () => {
    expect(render({ discipline: { status: "CONFIRMED" } })).toContain("Відповідник: Підтверджено");
  });

  it("є кандидат у розкладах, потрібне рішення студента", () => {
    expect(render({ discipline: { status: "NEEDS_MATCHING_CONFIRMATION" } })).toContain(
      "Відповідник: Підтвердьте відповідник",
    );
  });

  it("відповідника в розкладах немає", () => {
    expect(render({ discipline: { status: "NOT_FOUND_IN_SCHEDULE" }, groups: [], lessons: [] })).toContain(
      "Відповідник: Не знайдено в розкладах",
    );
  });

  it("підтверджена відсутність занять — окремий стан без підпису «Відповідник:» і без чипа повноти", () => {
    const html = render({ discipline: { status: "NO_SCHEDULED_CLASSES", dataComplete: true }, groups: [], lessons: [] });
    expect(html).toContain("Немає планових занять (підтверджено студентом)");
    expect(html).not.toContain("Відповідник:");
    expect(html).not.toContain("Повнота:");
  });
});

describe("DisciplineDetail: чип повноти даних", () => {
  it("повні дані: чип називає, чиї дані повні, без підпису «Повнота:»", () => {
    const html = render({ discipline: { dataComplete: true } });
    expect(html).toContain("Дані дисципліни: повні");
    expect(html).not.toContain("Повнота:");
  });

  it("неповні дані: підтверджений відповідник не означає повноти груп", () => {
    const html = render({ discipline: { status: "CONFIRMED", dataComplete: false } });
    expect(html).toContain("Відповідник: Підтверджено");
    expect(html).toContain("Дані дисципліни: неповні");
    expect(html).not.toContain("Повнота:");
  });
});

describe("DisciplineDetail: кнопка «Підтвердити розклад» у шапці", () => {
  it("стоїть біля назви дисципліни, зліва від меню дій, а не в блоці груп", () => {
    const html = render();
    const button = html.indexOf('aria-label="Підтвердити розклад: Алгоритми та структури даних"');
    const menu = html.indexOf('aria-label="Дії з дисципліною: Алгоритми та структури даних"');
    const groupsHeading = html.indexOf("Академічні групи");
    expect(button).toBeGreaterThan(-1);
    expect(button).toBeLessThan(menu);
    expect(menu).toBeLessThan(groupsHeading);
    expect(html.indexOf("Підтвердити розклад")).toBeLessThan(groupsHeading);
  });

  it("пояснення про неповні групи — у title кнопки, а підсумку «Підтверджено груп» немає", () => {
    const html = render();
    expect(html).toContain('title="Групи з неповними або некоректними даними лишаться непідтвердженими."');
    expect(html).not.toContain("Підтверджено груп");
  });

  it("без непідтверджених груп кнопки немає", () => {
    const confirmed = { ...group(), status: "COMPLETE" } as GroupDTO;
    expect(render({ groups: [confirmed] })).not.toContain("Підтвердити розклад");
  });
});

describe("DisciplineDetail: тип і джерело", () => {
  it("називає тип дисципліни", () => {
    expect(render()).toContain("Нормативна");
    expect(render({ discipline: { type: "ELECTIVE_PROFESSIONAL" } })).toContain("Вибіркова (професійна)");
  });

  it("невизначений тип показується як невизначений", () => {
    expect(render({ discipline: { type: null } })).toContain("Тип не визначено");
  });

  it("джерело — файл розкладу, з якого імпортовано групу й заняття", () => {
    const html = render({ groups: [group(imported("f1"))], lessons: [lesson("l1", imported("f1"))] });
    expect(html).toContain("Джерело: Розклад 1.xlsx");
  });

  it("кілька джерел через кому, без повторів", () => {
    const html = render({
      groups: [group(imported("f1", "f2"))],
      lessons: [lesson("l1", imported("f2"))],
    });
    expect(html).toContain("Джерело: Розклад 1.xlsx, Розклад 2.docx");
  });

  it("ручні записи без джерел: рядка «Джерело:» немає", () => {
    const html = render({ groups: [group(manualProvenance)], lessons: [lesson("l1", manualProvenance)] });
    expect(html).not.toContain("Джерело:");
  });
});

describe("DisciplineDetail: позначки походження", () => {
  it("«Додано вручну» і «Змінено вручну» біля стану дисципліни", () => {
    const html = render({
      discipline: { provenance: { sources: [], addedManually: true, manuallyEditedFields: ["type"] } },
    });
    expect(html).toContain("Додано вручну");
    expect(html).toContain("Змінено вручну");
  });
});

describe("DisciplineDetail: деталі завжди видимі, згортання немає", () => {
  it("немає кнопки згортання чи розгортання", () => {
    const html = render();
    expect(html).not.toContain("Згорнути дисципліну");
    expect(html).not.toContain("Розгорнути дисципліну");
    expect(html).not.toContain('aria-controls="discipline-d1-body"');
  });

  it("групи й заняття присутні без жодної дії студента", () => {
    const html = render();
    expect(html).toContain("Група 1");
    expect(html).toContain("Практичне");
  });
});
