import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, FileDTO, GroupDTO, LessonDTO, ProvenanceDTO, ScheduleCourseDTO } from "../api";
import DisciplineDetail from "./DisciplineDetail";

// Тіло деталей дисципліни (Master-Detail, E4): спільні лекції й практичні групи компактними таблицями, підсумок групи,
// банер неповних даних і панелі порожніх станів. Стани, повноту й причини «Не розміщено» визначає backend; тут лише
// подання. Невідоме не вигадується (INV-05). Лабораторні не підтримуються й не показуються як тип заняття.

const noProvenance: ProvenanceDTO = { sources: [], addedManually: false, manuallyEditedFields: [] };
const imported = (fileId: string): ProvenanceDTO => ({
  sources: [{ fileId, generation: 1, sourceRecordId: `r-${fileId}`, location: "рядок 5" }],
  addedManually: false,
  manuallyEditedFields: [],
});

const files = [
  { id: "f1", filename: "Розклад 1.xlsx" },
  { id: "f2", filename: "Розклад 2.docx" },
] as unknown as FileDTO[];
const courses: ScheduleCourseDTO[] = [{ id: "c1", fileId: "f1", name: "Інший курс", location: "рядок 3" }];

const placeable = { status: "PLACEABLE", reasons: [] } as LessonDTO["calendarPlacement"];

function lesson(id: string, over: Record<string, unknown> = {}): LessonDTO {
  return {
    id,
    disciplineId: "d1",
    type: "PRACTICE",
    groupIds: ["g1"],
    day: 2,
    startTime: "15:00",
    endTime: "16:20",
    weeks: [1, 4, 5, 6, 7, 9, 10, 11],
    room: "1-313",
    teacher: "Викладач 4",
    calendarPlacement: placeable,
    provenance: noProvenance,
    ...over,
  } as unknown as LessonDTO;
}

function group(id: string, name: string, lessonIds: string[], status = "UNCHECKED_MISSING_DATA"): GroupDTO {
  return { id, disciplineId: "d1", name, status, lessonIds, provenance: noProvenance } as unknown as GroupDTO;
}

function discipline(over: Partial<DisciplineDTO> = {}): DisciplineDTO {
  return {
    id: "d1",
    name: "Методи оптимізації",
    type: "MANDATORY",
    semester: "AUTUMN",
    status: "CONFIRMED",
    dataComplete: false,
    provenance: noProvenance,
    ...over,
  } as DisciplineDTO;
}

function render(o: {
  discipline?: Partial<DisciplineDTO>;
  groups?: GroupDTO[];
  lessons?: LessonDTO[];
  courses?: ScheduleCourseDTO[];
}): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline(o.discipline)}
        groups={o.groups ?? []}
        lessons={o.lessons ?? []}
        candidates={[]}
        courses={o.courses ?? courses}
        files={files}
        unresolved={[]}
        revision={1}
        weekLimit={14}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );
}

const count = (html: string, text: string) => html.split(text).length - 1;

describe("DisciplineDetail: спільні лекції", () => {
  const lecture = lesson("lec", { type: "LECTURE", groupIds: [], day: 2, startTime: "13:30", endTime: "14:50" });
  const g1 = group("g1", "1", ["p1", "lec"]);
  const html = render({ groups: [g1], lessons: [lesson("p1"), lecture] });

  it("окремий блок «Спільні лекції» з поясненням, що вони обов'язкові для всіх груп", () => {
    expect(html).toContain("Спільні лекції");
    expect(html).toContain("Обов’язкові для всіх груп");
  });

  it("лекції подано таблицею із заголовками колонок", () => {
    expect(html).toContain("<table");
    for (const column of ["Тип", "День і час", "Аудиторія", "Тижні", "Викладач"]) {
      expect(html).toMatch(new RegExp(`<th[^>]*scope="col"[^>]*>${column}</th>`));
    }
  });

  // Фрагмент блоку лекцій: від його заголовка до таблиці, щоб не плутати з чипами шапки й груп.
  const lecturesHeader = (h: string) => h.slice(h.indexOf("Спільні лекції"), h.indexOf("<table"));

  it("чип «Дані лекцій: не перевірено» біля лекцій, доки розклад не підтверджено (група неперевірена)", () => {
    expect(lecturesHeader(html)).toContain("Дані лекцій: не перевірено");
    expect(lecturesHeader(html)).not.toContain("Дані лекцій: повні");
    expect(lecturesHeader(html)).not.toContain("неповні");
  });

  it("чип «Дані лекцій: повні» з'являється після підтвердження розкладу (група підтверджена), коли лекції повні", () => {
    const confirmed = render({
      groups: [group("g1", "1", ["p1", "lec"], "COMPLETE")],
      lessons: [lesson("p1"), lecture],
    });
    expect(lecturesHeader(confirmed)).toContain("Дані лекцій: повні");
    expect(lecturesHeader(confirmed)).not.toContain("не перевірено");
  });

  it("чип «Дані лекцій: неповні» біля лекцій, коли в одній немає дня чи часу", () => {
    const unplaced = lesson("lec", {
      type: "LECTURE",
      groupIds: [],
      day: null,
      startTime: null,
      endTime: null,
      weeks: null,
      calendarPlacement: { status: "UNPLACED", reasons: ["MISSING_DAY"] },
    });
    const partial = render({ groups: [g1], lessons: [lesson("p1"), unplaced] });
    expect(lecturesHeader(partial)).toContain("Дані лекцій: неповні");
    expect(lecturesHeader(partial)).not.toContain("Дані лекцій: повні");
  });

  // Фрагмент від заголовка блоку лекцій до списку груп: попередження про лекцію стоїть у блоці лекцій.
  const lecturesBlock = (h: string) => h.slice(h.indexOf("Спільні лекції"), h.indexOf("Академічні групи"));

  it("попередження біля неповної лекції пояснює, що групи не підтвердяться, доки її не виправлено", () => {
    const unplaced = lesson("lec", {
      type: "LECTURE",
      groupIds: [],
      weeks: null,
      calendarPlacement: { status: "UNPLACED", reasons: ["MISSING_WEEKS"] },
    });
    const partial = render({ groups: [g1], lessons: [lesson("p1"), unplaced] });
    expect(lecturesBlock(partial)).toContain("Дані спільної лекції неповні");
    expect(lecturesBlock(partial)).toContain("не можна підтвердити");
  });

  it("попередження про лекцію немає, коли лекції повні", () => {
    expect(html).not.toContain("Дані спільної лекції неповні");
  });

  it("лекція, не розміщена лише через нерозвʼязаний дубль, неповною не вважається: правка лекції цього не змінить", () => {
    const duplicate = lesson("lec", {
      type: "LECTURE",
      groupIds: [],
      calendarPlacement: { status: "UNPLACED", reasons: ["UNRESOLVED_DUPLICATE"] },
    });
    const h = render({ groups: [group("g1", "1", ["p1"], "COMPLETE")], lessons: [lesson("p1"), duplicate] });
    expect(lecturesHeader(h)).toContain("Дані лекцій: повні");
    expect(h).not.toContain("Дані спільної лекції неповні");
  });

  it("блок лекцій не з'являється, коли спільних лекцій немає", () => {
    const none = render({ groups: [group("g1", "1", ["p1"])], lessons: [lesson("p1")] });
    expect(none).not.toContain("Спільні лекції");
  });
});

describe("DisciplineDetail: рядок заняття в таблиці", () => {
  const g1 = group("g1", "1", ["p1"]);

  it("день, час, аудиторія, тижні діапазонами й викладач", () => {
    const html = render({ groups: [g1], lessons: [lesson("p1")] });
    expect(html).toContain("Вт 15:00–16:20");
    expect(html).toContain("1-313");
    expect(html).toContain("1, 4–7, 9–11");
    expect(html).toContain("Викладач 4");
  });

  it("аудиторія й викладач необов'язкові: порожні не вважаються помилкою", () => {
    const html = render({ groups: [g1], lessons: [lesson("p1", { room: null, teacher: null })] });
    expect(html).not.toContain("Не розміщено");
    expect(html).not.toContain("день не вказано");
    expect(html).not.toContain("тижні не вказано");
  });

  it("невідомі день, час і тижні лишаються невідомими", () => {
    const html = render({
      groups: [g1],
      lessons: [
        lesson("p1", {
          day: null,
          startTime: null,
          endTime: null,
          weeks: null,
          calendarPlacement: { status: "UNPLACED", reasons: ["MISSING_DAY", "MISSING_TIME", "MISSING_WEEKS"] },
        }),
      ],
    });
    expect(html).toContain("день не вказано");
    expect(html).toContain("?–?");
    expect(html).toContain("тижні не вказано");
  });

  it("лабораторні не підтримуються: заняття без типу не називається лабораторним", () => {
    const html = render({ groups: [g1], lessons: [lesson("p1", { type: null })] });
    expect(html).toContain("Тип не визначено");
    expect(html).not.toContain("Лабораторн");
  });

  it("дії над заняттям — у меню з контекстною назвою; id тригера лишається опорою повернення фокуса", () => {
    const html = render({ groups: [g1], lessons: [lesson("p1")] });
    expect(html).toContain('aria-label="Дії із заняттям: практичне, Вт 15:00"');
    expect(html).toContain('id="edit-lesson-g1-p1"');
    expect(html).not.toContain('aria-label="Видалити заняття');
  });
});

describe("DisciplineDetail: джерело окремого заняття", () => {
  it("один файл-джерело: названо лише в шапці, у рядках не повторюється", () => {
    const html = render({
      groups: [group("g1", "1", ["p1"])],
      lessons: [lesson("p1", { provenance: imported("f1") })],
    });
    expect(count(html, "Розклад 1.xlsx")).toBe(1);
  });

  it("кілька файлів-джерел: кожне заняття підписано своїм файлом", () => {
    const html = render({
      groups: [group("g1", "1", ["p1", "p2"])],
      lessons: [lesson("p1", { provenance: imported("f1") }), lesson("p2", { provenance: imported("f2"), day: 4 })],
    });
    expect(count(html, "Розклад 1.xlsx")).toBe(2);
    expect(count(html, "Розклад 2.docx")).toBe(2);
  });
});

describe("DisciplineDetail: група", () => {
  it("заголовок блоку груп показує, скільки груп перевірено", () => {
    const html = render({
      groups: [group("g1", "1", ["p1"], "COMPLETE"), group("g2", "2", ["p2"])],
      lessons: [lesson("p1"), lesson("p2", { groupIds: ["g2"] })],
    });
    expect(html).toContain("Академічні групи");
    expect(html).toContain("1 з 2 перевірено");
  });

  it("у шапці групи — кількість її практичних із правильним відмінюванням", () => {
    const many = Array.from({ length: 5 }, (_, i) => lesson(`p${i}`, { day: i + 1 }));
    const html = render({
      groups: [group("g1", "1", many.map((l) => l.id)), group("g2", "2", ["q1"]), group("g3", "3", ["r1", "r2"])],
      lessons: [...many, lesson("q1", { groupIds: ["g2"] }), lesson("r1", { groupIds: ["g3"] }), lesson("r2", { groupIds: ["g3"] })],
    });
    expect(html).toContain("5 занять");
    expect(html).toContain("1 заняття");
    expect(html).toContain("2 заняття");
  });

  it("спільна лекція не входить до кількості занять групи", () => {
    const lecture = lesson("lec", { type: "LECTURE", groupIds: [] });
    const html = render({ groups: [group("g1", "1", ["p1", "lec"])], lessons: [lesson("p1"), lecture] });
    expect(html).toContain("1 заняття");
    expect(html).not.toContain("2 заняття");
  });

  it("група без практичних: попередження лишається, кількість занять не показується як «0 занять»", () => {
    const html = render({ groups: [group("g1", "1", [])], lessons: [] });
    expect(html).toContain("Занять немає");
    expect(html).not.toContain("0 занять");
  });
});

describe("DisciplineDetail: заняття з неповними даними", () => {
  const unplaced = lesson("p1", {
    day: null,
    startTime: null,
    endTime: null,
    weeks: null,
    calendarPlacement: { status: "UNPLACED", reasons: ["MISSING_DAY"] },
  });

  it("група з нерозміщеним заняттям має банер і кнопку «Виправити», підтвердження лишається за сервером", () => {
    const html = render({ groups: [group("g1", "1", ["p1"])], lessons: [unplaced] });
    expect(html).toContain("заняття з неповними даними");
    expect(html).toContain(">Виправити<");
    expect(html).toContain("не вказано день");
    expect(html).toContain("Підтвердити розклад");
  });

  it("кнопка «Виправити» відкриває те саме редагування: доступна назва не змінюється", () => {
    const html = render({ groups: [group("g1", "1", ["p1"])], lessons: [unplaced] });
    expect(html).toContain('aria-label="Змінити заняття: практичне, день не вказано ?"');
  });

  it("група без нерозміщених занять: банера й «Виправити» немає, є лише меню дій заняття", () => {
    const html = render({ groups: [group("g1", "1", ["p1"])], lessons: [lesson("p1")] });
    expect(html).not.toContain("заняття з неповними даними");
    expect(html).not.toContain(">Виправити<");
    expect(html).toContain('aria-label="Дії із заняттям: практичне, Вт 15:00"');
  });

  it("нерозміщене заняття: «Виправити» видима, а решта дій — у меню з окремим id", () => {
    const html = render({ groups: [group("g1", "1", ["p1"])], lessons: [unplaced] });
    expect(html).toContain('id="edit-lesson-g1-p1"');
    expect(html).toContain('aria-label="Дії із заняттям: практичне, день не вказано ?"');
  });
});

describe("DisciplineDetail: панель «Не знайдено в розкладах»", () => {
  const notFound = { status: "NOT_FOUND_IN_SCHEDULE" } as Partial<DisciplineDTO>;

  it("за наявності розкладів — заголовок, пояснення й дві дії в одній панелі", () => {
    const html = render({ discipline: notFound });
    expect(html).toContain("Курс не знайдено в доданих розкладах");
    expect(html).toContain("Відсутність у файлах не означає, що занять немає");
    expect(html).toContain("не знайдено відповідника");
    expect(count(html, ">Додати групу або заняття вручну<")).toBe(1);
    expect(html).toContain('aria-label="Немає планових занять: Методи оптимізації"');
  });

  it("розкладів ще немає — заголовок про додані розклади не показується", () => {
    const html = render({ discipline: notFound, courses: [] });
    expect(html).not.toContain("Курс не знайдено в доданих розкладах");
    expect(html).toContain("Розклади ще не додано");
  });
});

describe("DisciplineDetail: панель «Немає планових занять»", () => {
  const none = { status: "NO_SCHEDULED_CLASSES", dataComplete: true } as Partial<DisciplineDTO>;

  it("пояснює, що вибір групи не вимагається, і пропонує повернути звичайні заняття", () => {
    const html = render({ discipline: none });
    expect(html).toContain("Підтверджено відсутність планових занять");
    expect(html).toContain("вибір групи");
    expect(count(html, ">Повернути регулярні заняття<")).toBe(1);
  });

  it("ручне додавання групи лишається доступним", () => {
    expect(render({ discipline: none })).toContain("Додати групу або заняття вручну");
  });

  it("є групи — панелі немає, лишається звичайний список груп із кнопкою повернення", () => {
    const html = render({
      discipline: none,
      groups: [group("g1", "1", ["p1"], "COMPLETE")],
      lessons: [lesson("p1")],
    });
    expect(html).not.toContain("Підтверджено відсутність планових занять");
    expect(html).toContain("Група 1");
    expect(count(html, ">Повернути регулярні заняття<")).toBe(1);
  });
});
