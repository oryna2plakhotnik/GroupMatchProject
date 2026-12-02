import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  DisciplineDTO,
  FileDTO,
  GroupDTO,
  LessonDTO,
  MappingCandidateDTO,
  ScheduleCourseDTO,
  UnresolvedRecordDTO,
} from "../api";
import { CONFIRM_LABELS } from "../lib/labels";
import DisciplineDetail from "./DisciplineDetail";

// Рендер у рядок (середовище node): початковий стан картки дисципліни на /check для даних із розкладу.

const noProvenance = { sources: [], addedManually: false, manuallyEditedFields: [] };

function discipline(status: DisciplineDTO["status"]): DisciplineDTO {
  return {
    id: "d1",
    name: "Методи оптимізації та дослідження операцій",
    type: "MANDATORY",
    semester: "AUTUMN",
    status,
    dataComplete: false,
    provenance: noProvenance,
  } as unknown as DisciplineDTO;
}

const files = [{ id: "f1", filename: "Розклад 1.xlsx" }] as unknown as FileDTO[];
const courses: ScheduleCourseDTO[] = [
  { id: "c1", fileId: "f1", name: "Методи оптимізації та дослідження операцій", location: "рядок 20" },
];
const candidates: MappingCandidateDTO[] = [{ disciplineId: "d1", courseRecordIds: ["c1"], matchKind: "EXACT" }];

const importedProvenance = {
  sources: [{ fileId: "f1", generation: 1, sourceRecordId: "r1", location: "рядок 20" }],
  addedManually: false,
  manuallyEditedFields: [],
};

function lesson(id: string, placement: LessonDTO["calendarPlacement"], over: Record<string, unknown> = {}): LessonDTO {
  return {
    id,
    disciplineId: "d1",
    type: "PRACTICE",
    day: 2,
    startTime: "15:00",
    endTime: "16:20",
    weeks: [1, 4],
    groupIds: ["g1"],
    room: null,
    teacher: null,
    calendarPlacement: placement,
    provenance: importedProvenance,
    ...over,
  } as unknown as LessonDTO;
}

const group = {
  id: "g1",
  disciplineId: "d1",
  name: "1",
  status: "COMPLETE",
  lessonIds: ["l1"],
  provenance: importedProvenance,
} as unknown as GroupDTO;

interface Overrides {
  status?: DisciplineDTO["status"];
  groups?: GroupDTO[];
  lessons?: LessonDTO[];
  candidates?: MappingCandidateDTO[];
  courses?: ScheduleCourseDTO[];
  unresolved?: UnresolvedRecordDTO[];
}

function render(o: Overrides = {}): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline(o.status ?? "NEEDS_MATCHING_CONFIRMATION")}
        groups={o.groups ?? []}
        lessons={o.lessons ?? []}
        candidates={o.candidates ?? candidates}
        courses={o.courses ?? courses}
        files={files}
        unresolved={o.unresolved ?? []}
        revision={1}
        weekLimit={14}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("DisciplineCard: зіставлення з розкладом", () => {
  it("NEEDS_MATCHING_CONFIRMATION показує кандидата з кнопкою підтвердження", () => {
    const html = render();
    expect(html).toContain("Підтвердьте відповідник");
    expect(html).toContain("Підтвердити відповідник");
    expect(html).toContain("Точний збіг назви");
  });

  it("жодного тексту про те, що розклади додаються в наступній версії", () => {
    for (const status of ["NEEDS_MATCHING_CONFIRMATION", "NOT_FOUND_IN_SCHEDULE", "CONFIRMED"] as const) {
      expect(render({ status })).not.toContain("наступній версії");
    }
  });

  it("NOT_FOUND_IN_SCHEDULE без жодного курсу: розкладів ще не додано, кнопки підтвердження немає", () => {
    const html = render({ status: "NOT_FOUND_IN_SCHEDULE", candidates: [], courses: [] });
    expect(html).toContain("Розклади ще не додано");
    expect(html).not.toContain("Підтвердити відповідник");
  });

  it("NOT_FOUND_IN_SCHEDULE за наявності розкладів: відповідника не знайдено, ручне додавання лишається", () => {
    const html = render({ status: "NOT_FOUND_IN_SCHEDULE", candidates: [] });
    expect(html).toContain("не знайдено відповідника");
    expect(html).toContain("Додати групу або заняття вручну");
  });

  it("CONFIRMED показує групу й заняття розкладу з файлом-джерелом, без кнопки підтвердження", () => {
    const html = render({
      status: "CONFIRMED",
      candidates: [],
      groups: [group],
      lessons: [lesson("l1", { status: "PLACEABLE", reasons: [] })],
    });
    expect(html).toContain("Група 1");
    expect(html).toContain("Розклад 1.xlsx");
    expect(html).not.toContain("Підтвердити відповідник");
    expect(html).not.toContain("Не розміщено");
  });

  it("UNPLACED-заняття показує причину й не вигадує тижні", () => {
    const html = render({
      status: "CONFIRMED",
      candidates: [],
      groups: [group],
      lessons: [lesson("l1", { status: "UNPLACED", reasons: ["MISSING_WEEKS"] }, { weeks: null })],
    });
    expect(html).toContain("Не розміщено");
    expect(html).toContain("тижні не вказано");
    expect(html).not.toContain("тижні тижні");
  });

  it("нерозв'язані записи дисципліни показують місце в файлі й причину", () => {
    const unresolved = {
      id: "u1",
      fileId: "f1",
      disciplineId: "d1",
      groupIds: [],
      location: "рядок 33",
      code: "UNSUPPORTED_LESSON_MODEL",
      message: "Лабораторні заняття не підтримуються.",
    } as unknown as UnresolvedRecordDTO;
    const html = render({ status: "CONFIRMED", candidates: [], unresolved: [unresolved] });
    expect(html).toContain("рядок 33");
    expect(html).toContain("Лабораторні заняття не підтримуються.");
  });

  it("ручний запис без джерел не отримує підпису файлу", () => {
    const manual = { ...group, provenance: { sources: [], addedManually: true, manuallyEditedFields: [] } } as GroupDTO;
    const html = render({
      status: "CONFIRMED",
      candidates: [],
      groups: [manual],
      lessons: [lesson("l1", { status: "PLACEABLE", reasons: [] }, { provenance: { sources: [], addedManually: true, manuallyEditedFields: [] } })],
    });
    expect(html).toContain("Додано вручну");
    expect(html).not.toContain("Розклад 1.xlsx");
  });

  it("спільна лекція показується один раз, а в групах — лише практичні", () => {
    const placeable = { status: "PLACEABLE", reasons: [] } as LessonDTO["calendarPlacement"];
    const lecture = lesson("l2", placeable, { type: "LECTURE", groupIds: [], day: 1 });
    const g1 = { ...group, id: "g1", name: "1", lessonIds: ["l1", "l2"] } as GroupDTO;
    const g2 = { ...group, id: "g2", name: "2", lessonIds: ["l3", "l2"] } as GroupDTO;
    const html = render({
      status: "CONFIRMED",
      candidates: [],
      groups: [g1, g2],
      lessons: [lesson("l1", placeable), lesson("l3", placeable, { groupIds: ["g2"] }), lecture],
    });
    expect(html.split("Лекція (спільна)").length - 1).toBe(1);
    expect(html.split("Практичне").length - 1).toBe(2);
    expect(html.indexOf("Лекція (спільна)")).toBeLessThan(html.indexOf("Група 1"));
  });

  it("група лише зі спільною лекцією: практичних занять немає — попередження лишається", () => {
    const placeable = { status: "PLACEABLE", reasons: [] } as LessonDTO["calendarPlacement"];
    const lecture = lesson("l2", placeable, { type: "LECTURE", groupIds: [], day: 1 });
    const g1 = { ...group, lessonIds: ["l2"] } as GroupDTO;
    const html = render({ status: "CONFIRMED", candidates: [], groups: [g1], lessons: [lecture] });
    expect(html).toContain("Занять немає");
    expect(html.split("Лекція (спільна)").length - 1).toBe(1);
  });
});

describe("DisciplineCard: кнопка «Немає планових занять» за підтвердженими заняттями", () => {
  // Доступна назва кнопки будується з тієї ж константи, що й у AttendanceButton: зміна підпису не робить тести порожніми.
  const noClassesButton = `aria-label="${CONFIRM_LABELS.noClasses}:`;
  const withLesson = {
    groups: [group],
    lessons: [lesson("l1", { status: "PLACEABLE", reasons: [] })],
  };

  it("є підтверджена група — кнопки немає", () => {
    const html = render({ status: "CONFIRMED", candidates: [], ...withLesson });
    // Шукаємо саме кнопку за її доступною назвою: сама фраза є й у підказці, чому кнопку приховано.
    expect(html).not.toContain(noClassesButton);
  });

  it("кнопку приховано через підтверджену групу — картка пояснює, що робити (скасувати підтвердження груп)", () => {
    const html = render({ status: "CONFIRMED", candidates: [], ...withLesson });
    expect(html).toContain("спершу скасуйте підтвердження груп");
  });

  it("підказки немає, коли кнопка доступна", () => {
    expect(render({ status: "NOT_FOUND_IN_SCHEDULE", candidates: [] })).not.toContain("спершу скасуйте підтвердження груп");
    expect(render({ status: "NO_SCHEDULED_CLASSES", candidates: [], ...withLesson })).not.toContain(
      "спершу скасуйте підтвердження груп",
    );
  });

  it("немає підтверджених занять — дія доступна", () => {
    // Порожня дисципліна: кнопка в панелі стану.
    expect(render({ status: "NOT_FOUND_IN_SCHEDULE", candidates: [] })).toContain(noClassesButton);
    // E5a: за наявності груп «Немає планових занять» — пункт меню дисципліни. Меню закрите, тому в розмітці є лише
    // його тригер, а підказки «спершу скасуйте підтвердження» немає, бо дія доступна. Що пункт саме доступний
    // (а не заблокований), перевіряє `lib/menuActions.test.ts`.
    const unchecked: GroupDTO = { ...group, status: "UNCHECKED_MISSING_DATA" };
    const html = render({ status: "CONFIRMED", candidates: [], groups: [unchecked] });
    expect(html).toContain('aria-label="Дії з дисципліною: Методи оптимізації та дослідження операцій"');
    expect(html).not.toContain("спершу скасуйте підтвердження груп");
  });

  it("NO_SCHEDULED_CLASSES — пропонує повернути регулярні заняття, навіть із підтвердженою групою", () => {
    const html = render({ status: "NO_SCHEDULED_CLASSES", candidates: [], ...withLesson });
    expect(html).toContain("Повернути регулярні заняття");
  });
});
