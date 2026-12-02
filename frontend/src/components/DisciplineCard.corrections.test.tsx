import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, GroupDTO, LessonDTO } from "../api";
import DisciplineDetail from "./DisciplineDetail";

// 8.3: «Змінити» й «Видалити» для груп і занять, «Змінено вручну»; для дисципліни ІНП видалення немає.

const clean: { sources: never[]; addedManually: boolean; manuallyEditedFields: string[] } = {
  sources: [],
  addedManually: false,
  manuallyEditedFields: [],
};
const discipline = {
  id: "d1",
  name: "Алгебра",
  type: "MANDATORY",
  semester: "AUTUMN",
  status: "NEEDS_CONFIRMATION",
  dataComplete: false,
  provenance: clean,
} as unknown as DisciplineDTO;
const lesson = (id: string, type: string, provenance = clean) =>
  ({
    id,
    disciplineId: "d1",
    type,
    day: 2,
    startTime: "10:00",
    endTime: "11:20",
    weeks: [1],
    groupIds: ["g1"],
    room: null,
    teacher: null,
    calendarPlacement: { status: "PLACED", reasons: [] },
    provenance,
  }) as unknown as LessonDTO;
const group = (provenance = clean) =>
  ({ id: "g1", name: "1", status: "INCOMPLETE", lessonIds: ["p1", "lec"], provenance }) as unknown as GroupDTO;

function render(g: GroupDTO, lessons: LessonDTO[]) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline}
        groups={[g]}
        lessons={lessons}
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
}

const lessons = [lesson("p1", "PRACTICE"), lesson("lec", "LECTURE")];

describe("DisciplineCard: виправлення й видалення", () => {
  // E5a: дії «Змінити»/«Видалити» перенесено в контекстні меню (за погодженням команди). Вимога та сама: кожна дія має
  // контекстну доступну назву. Точні назви пунктів перевіряє `lib/menuActions.test.ts`; тут — що меню є біля кожної
  // групи й заняття (із доступною назвою), а пункти з'являються в розмітці лише відкритого меню.
  it("дії над групою зібрано в меню з контекстною доступною назвою", () => {
    const html = render(group(), lessons);
    expect(html).toContain('aria-label="Дії з групою 1: Алгебра"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).not.toContain('aria-label="Видалити групу 1: Алгебра"');
  });

  it("практичне заняття й спільна лекція мають власні меню дій з контекстною назвою", () => {
    const html = render(group(), lessons);
    expect(html.match(/aria-label="Дії із заняттям/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Дії із заняттям: практичне, Вт 10:00"');
    expect(html).toContain('aria-label="Дії із заняттям: спільна лекція, Вт 10:00"');
  });

  it("дисципліну ІНП видалити не можна: кнопки немає, є пояснення", () => {
    const html = render(group(), lessons);
    expect(html).not.toMatch(/Видалити дисципліну/);
    expect(html).toContain("Дисципліну ІНП видалити не можна");
  });

  it("діалог видалення пояснює, що це для помилок розпізнавання, а не для виключення групи", () => {
    const html = render(group(), lessons);
    expect(html).toContain("помилково розпізнан");
  });
});

describe("DisciplineCard: «Змінено вручну»", () => {
  it("група й заняття з manuallyEditedFields мають позначку", () => {
    const edited = { ...clean, manuallyEditedFields: ["weeks"] };
    const html = render(group({ ...clean, manuallyEditedFields: ["name"] }), [lesson("p1", "PRACTICE", edited), lesson("lec", "LECTURE")]);
    expect(html.match(/Змінено вручну/g)).toHaveLength(2);
  });

  it("без правок позначки немає", () => {
    expect(render(group(), lessons)).not.toContain("Змінено вручну");
  });
});

describe("DisciplineCard: практичне, спільне для кількох груп", () => {
  it("id кнопок «Змінити» унікальні: заняття під двома групами не дублює ідентифікатори", () => {
    const shared = { ...lesson("p1", "PRACTICE"), groupIds: ["g1", "g2"] } as LessonDTO;
    const g1 = { ...group(), lessonIds: ["p1"] } as GroupDTO;
    const g2 = { ...group(), id: "g2", name: "2", lessonIds: ["p1"] } as GroupDTO;
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <DisciplineDetail
          discipline={discipline}
          groups={[g1, g2]}
          lessons={[shared]}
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
    const ids = [...html.matchAll(/id="(edit-lesson-[^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});
