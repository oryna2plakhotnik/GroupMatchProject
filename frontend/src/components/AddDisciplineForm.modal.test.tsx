import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AddDisciplineForm from "./AddDisciplineForm";
import AddDisciplineModal from "./AddDisciplineModal";
import { DirtyFormsProvider } from "./DirtyFormsProvider";

// «Додати пропущену дисципліну» у модальному вікні (E6): форма без згортання й без власного заголовка (його задає
// вікно), «Скасувати» закриває вікно через єдиний захист. Поза вікном форма не змінюється (AddDisciplineForm.test).

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DirtyFormsProvider>{node}</DirtyFormsProvider>
    </QueryClientProvider>,
  );

describe("AddDisciplineForm з onClose (у модальному вікні)", () => {
  const html = wrap(<AddDisciplineForm revision={1} onChanged={() => {}} onClose={() => {}} />);

  it("одразу показує поля: посилання-розгортача немає", () => {
    expect(html).toContain("Назва дисципліни");
    expect(html).toContain("Додати дисципліну");
    expect(html).not.toContain(">Додати пропущену дисципліну ІНП<");
  });

  it("власного заголовка форма не дублює: назву задає вікно", () => {
    expect(html).not.toContain("Додати пропущену дисципліну ІНП");
  });

  it("пояснення меж лишається: це не додавання довільної дисципліни", () => {
    expect(html).toContain("не дозволяє додати довільну дисципліну");
  });

  it("є «Скасувати»", () => {
    expect(html).toContain("Скасувати");
  });
});

describe("AddDisciplineModal", () => {
  const html = wrap(<AddDisciplineModal revision={1} onChanged={() => {}} />);

  it("кнопка відкриває діалог: aria-haspopup=dialog, із тим самим підписом", () => {
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain("Додати пропущену дисципліну ІНП");
  });

  it("поки вікно закрите, полів форми в розмітці немає", () => {
    expect(html).not.toContain("Назва дисципліни");
  });
});
