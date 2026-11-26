import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, GroupDTO } from "../api";
import AttendanceButton from "./AttendanceButton";
import GroupConfirmButton from "./GroupConfirmButton";

// Рендер у рядок (середовище node, без jsdom): підписи й доступні назви кнопок за станом з сервера.
// Кліки, мутації й відображення 409 перевіряються вручну (епік 2 §12).

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      {node}
    </QueryClientProvider>,
  );

const group = (status: string) =>
  ({ id: "g1", name: "ІНФ-1", status }) as unknown as GroupDTO;
const discipline = (status: string) =>
  ({ id: "d1", name: "Бази даних", status }) as unknown as DisciplineDTO;

describe("GroupConfirmButton", () => {
  it("непідтверджена група пропонує підтвердити склад занять", () => {
    const html = wrap(
      <GroupConfirmButton
        group={group("UNCHECKED_MISSING_DATA")}
        disciplineName="Бази даних"
        revision={3}
        onChanged={() => {}}
      />,
    );
    expect(html).toContain("Підтвердити склад занять");
    expect(html).toContain(
      'aria-label="Підтвердити склад занять: група ІНФ-1, Бази даних"',
    );
  });

  it("підтверджена група (COMPLETE) пропонує скасувати підтвердження", () => {
    const html = wrap(
      <GroupConfirmButton
        group={group("COMPLETE")}
        disciplineName="Бази даних"
        revision={3}
        onChanged={() => {}}
      />,
    );
    expect(html).toContain("Скасувати підтвердження");
    expect(html).not.toContain(">Підтвердити склад занять<");
  });

  it("без запиту помилки немає", () => {
    const html = wrap(
      <GroupConfirmButton
        group={group("UNCHECKED_MISSING_DATA")}
        disciplineName="Бази даних"
        revision={3}
        onChanged={() => {}}
      />,
    );
    expect(html).not.toContain('role="alert"');
  });
});

describe("AttendanceButton", () => {
  it("для звичайного статусу пропонує підтвердити відсутність планових занять", () => {
    // Коли кнопку показувати, вирішує DisciplineCard (canDeclareNoClasses); сам компонент лише рендерить підпис за статусом.
    for (const status of ["CONFIRMED", "NOT_FOUND_IN_SCHEDULE", "NEEDS_MATCHING_CONFIRMATION"]) {
      const html = wrap(<AttendanceButton discipline={discipline(status)} revision={3} onChanged={() => {}} />);
      expect(html).toContain("Немає планових занять");
      expect(html).not.toContain("Повернути регулярні заняття");
    }
  });

  it("для NO_SCHEDULED_CLASSES пропонує повернути регулярні заняття", () => {
    const html = wrap(
      <AttendanceButton
        discipline={discipline("NO_SCHEDULED_CLASSES")}
        revision={3}
        onChanged={() => {}}
      />,
    );
    expect(html).toContain("Повернути регулярні заняття");
    expect(html).toContain(
      'aria-label="Повернути регулярні заняття: Бази даних"',
    );
  });
});
