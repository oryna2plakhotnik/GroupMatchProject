import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import { DirtyFormsProvider } from "./DirtyFormsProvider";
import GuardedModal from "./GuardedModal";
import LessonForm from "./LessonForm";

// LessonForm у модальному вікні (E6): назву вікна задає сам Modal, тож власного заголовка форма не дублює, а «Скасувати»
// з'являється й у режимі додавання та закриває вікно через єдиний захист незбережених змін. Поза вікном форма
// не змінюється (LessonForm.test, LessonForm.edit.test). Клік, фокус і діалог перевіряються вручну (чекліст PR).

const groups = [{ id: "g1", name: "1" }] as unknown as GroupDTO[];
const lesson = {
  id: "l1",
  disciplineId: "d1",
  type: "PRACTICE",
  day: 3,
  startTime: "10:00",
  endTime: "11:20",
  weeks: [1, 2],
  groupIds: ["g1"],
} as unknown as LessonDTO;

const inModal = (node: ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DirtyFormsProvider>
        <GuardedModal open title="Вікно" onClose={() => {}}>
          {node}
        </GuardedModal>
      </DirtyFormsProvider>
    </QueryClientProvider>,
  );

const standalone = (node: ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

const add = <LessonForm disciplineId="d1" groups={groups} revision={1} weekLimit={14} onChanged={() => {}} />;
const edit = <LessonForm lesson={lesson} disciplineId="d1" groups={groups} revision={1} weekLimit={14} onChanged={() => {}} />;

describe("LessonForm у модальному вікні: додавання", () => {
  const html = inModal(add);

  it("є «Скасувати», якого поза вікном у режимі додавання немає", () => {
    expect(html).toContain("Скасувати");
    expect(standalone(add)).not.toContain("Скасувати");
  });

  it("власного заголовка форма не показує: назву задає вікно", () => {
    expect(html).not.toContain("Додати заняття вручну");
    expect(standalone(add)).toContain("Додати заняття вручну");
  });

  it("кнопка додавання заняття й поля лишаються", () => {
    expect(html).toContain("Додати заняття");
    expect(html).toContain("Аудиторія");
    expect(html).toContain("Викладач");
  });
});

describe("LessonForm у модальному вікні: редагування", () => {
  const html = inModal(edit);

  it("власного заголовка «Змінити заняття» немає, кнопка збереження й «Скасувати» є", () => {
    expect(html).not.toContain("Змінити заняття");
    expect(html).toContain("Зберегти зміни");
    expect(html).toContain("Скасувати");
  });

  it("аудиторії й викладача при редагуванні немає (контракт редагування не змінюється)", () => {
    expect(html).not.toContain("Аудиторія");
    expect(html).not.toContain("Викладач");
  });
});
