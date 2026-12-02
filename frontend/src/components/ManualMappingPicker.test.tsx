import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, ScheduleCourseDTO } from "../api";
import ManualMappingPicker from "./ManualMappingPicker";

// Ручний вибір відповідника (E8). Студент сам вказує курс розкладу; сервіс нічого не рекомендує й не зіставляє
// автоматично. Курси, зайняті іншими дисциплінами, недоступні; остаточно перевіряє сервер.

const discipline = { id: "d1", name: "Чисельні методи", status: "NOT_FOUND_IN_SCHEDULE" } as unknown as DisciplineDTO;
const courses: ScheduleCourseDTO[] = [
  { id: "c1", fileId: "f1", name: "Чисельні методи (ФІ)", location: "рядок 5" },
  { id: "c2", fileId: "f1", name: "Чисельні методи в економіці", location: "рядок 9" },
];

const render = (over: Partial<Parameters<typeof ManualMappingPicker>[0]> = {}) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ManualMappingPicker
        discipline={discipline}
        courses={courses}
        mappings={[{ disciplineId: "d2", courseRecordIds: ["c2"] }]}
        disciplineNames={{ d2: "Економіка" }}
        revision={1}
        onChanged={() => {}}
        {...over}
      />
    </QueryClientProvider>,
  );

describe("ManualMappingPicker: закритий", () => {
  const html = render();

  it("лише кнопка «Обрати відповідник вручну» з aria-expanded=false", () => {
    expect(html).toContain("Обрати відповідник вручну");
    expect(html).toContain('aria-expanded="false"');
  });

  it("список курсів не показується, поки не відкрито", () => {
    expect(html).not.toContain("Чисельні методи (ФІ)");
  });
});

describe("ManualMappingPicker: відкритий", () => {
  const html = render({ defaultOpen: true });

  it("показує курси розкладів із назвою й місцем у файлі", () => {
    expect(html).toContain("Чисельні методи (ФІ)");
    expect(html).toContain("рядок 5");
    expect(html).toContain('type="checkbox"');
  });

  it("зайнятий іншою дисципліною курс недоступний і пояснений", () => {
    expect(html).toContain("Уже зіставлено з «Економіка»");
    expect(html.match(/disabled=""/g)).toHaveLength(1);
  });

  it("пояснює, що перевіряє студент, і не рекомендує нічого", () => {
    expect(html).toContain("Перевірте, що вибраний курс — це та сама дисципліна");
    expect(html.toLowerCase()).not.toContain("рекоменд");
    expect(html).not.toContain("автоматично підтверджено");
  });

  it("кнопка підтвердження недоступна (aria-disabled), поки нічого не вибрано", () => {
    expect(html).toContain("Підтвердити вибраний відповідник");
    expect(html).toContain('aria-disabled="true"');
  });
});
