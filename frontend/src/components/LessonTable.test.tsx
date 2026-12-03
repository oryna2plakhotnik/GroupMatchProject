import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FileDTO, LessonDTO } from "../api";
import LessonTable from "./LessonTable";

// Рендер у рядок (node, без jsdom): розмітка таблиці без внутрішньої прокрутки, «—» замість «тижні не вказано»,
// назва файлу-джерела в одному рядку.

const files = [
  { id: "f1", filename: "Розклад 1.xlsx" },
  { id: "f3", filename: "Розклад 3.xlsx" },
] as unknown as FileDTO[];

const lesson = (weeks: number[] | null, fileId = "f1"): LessonDTO =>
  ({
    id: `l-${fileId}`,
    type: "LECTURE",
    day: 1,
    startTime: "11:40",
    endTime: "13:00",
    room: "1-306",
    teacher: "[ВИКЛАДАЧ 1]",
    weeks,
    groupIds: [],
    provenance: {
      sources: [{ fileId, generation: 1, sourceRecordId: "r", location: "" }],
      addedManually: false,
      manuallyEditedFields: [],
    },
    calendarPlacement: weeks
      ? { status: "PLACEABLE", reasons: [] }
      : { status: "UNPLACED", reasons: ["MISSING_WEEKS"] },
  }) as unknown as LessonDTO;

const render = (weeks: number[] | null, fileId = "f1") =>
  renderToStaticMarkup(
    <LessonTable
      rows={[{ lesson: lesson(weeks, fileId), editKey: "k", buttonId: "b" }]}
      files={files}
      caption="Спільні лекції"
      visibleHeader
      showSources
      busy={false}
      labelOf={() => "лекція"}
      onEdit={() => {}}
      onDelete={() => {}}
    />,
  );

describe("LessonTable", () => {
  it("замість «тижні не вказано» показує «—», а читачам екрана лишає пояснення", () => {
    const html = render(null);
    expect(html).toContain('<span aria-hidden="true">—</span>');
    expect(html).toContain('<span class="sr-only">тижні не вказано</span>');
  });

  it("відомі тижні показує як є", () => {
    expect(render([1, 2, 3, 4, 5, 6, 7])).toContain("1–7");
  });

  it("назва файлу-джерела не переноситься всередині назви", () => {
    const html = render([1, 2]);
    expect(html).toMatch(/<span class="whitespace-nowrap">Розклад 1\.xlsx<\/span>/);
  });

  it("таблиця не має внутрішньої горизонтальної прокрутки й мінімальної ширини", () => {
    const html = render([1, 2]);
    expect(html).not.toContain("overflow-x-auto");
    expect(html).not.toContain("min-w-[");
  });
});

describe("LessonTable: кнопка «Виправити»", () => {
  const withReasons = (reasons: string[]) => {
    const l = lesson([1, 2]);
    l.calendarPlacement = { status: "UNPLACED", reasons } as LessonDTO["calendarPlacement"];
    return renderToStaticMarkup(
      <LessonTable
        rows={[{ lesson: l, editKey: "k", buttonId: "b" }]}
        files={files}
        caption="Заняття"
        showSources={false}
        busy={false}
        labelOf={() => "практичне"}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
    );
  };

  it("є, коли заняттю бракує даних", () => {
    expect(withReasons(["MISSING_WEEKS"])).toContain("Виправити");
  });

  it("немає, коли заняття не розміщене лише через нерозвʼязаний дубль: його знімає рішення щодо дубля", () => {
    const html = withReasons(["UNRESOLVED_DUPLICATE"]);
    expect(html).not.toContain("Виправити");
    expect(html).toContain("Не розміщено");
    expect(html).toContain("є нерозв’язаний дубль");
  });
});
