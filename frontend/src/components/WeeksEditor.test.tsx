import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PeriodDTO } from "../api";
import { DirtyFormsProvider } from "./DirtyFormsProvider";
import WeeksEditor, { WeeksEditorContent } from "./WeeksEditor";

// Редагування кількості навчальних тижнів у шапці (лише на /check, через локальний slot). Семестр не редагується:
// контракт `PATCH /session` змінює лише `weekCount`. Поля в розмітці немає, поки вікно закрите.

const period = { semester: "AUTUMN", weekCount: 14, effectiveWeekCount: 14 } as unknown as PeriodDTO;
const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DirtyFormsProvider>{node}</DirtyFormsProvider>
    </QueryClientProvider>,
  );

describe("WeeksEditorContent", () => {
  const html = wrap(<WeeksEditorContent period={period} revision={1} onChanged={() => {}} />);

  it("кнопка-олівець із доступною назвою відкриває діалог", () => {
    expect(html).toContain('aria-label="Змінити кількість тижнів"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('type="button"');
  });

  it("поки вікно закрите, поля введення немає", () => {
    expect(html).not.toContain('type="number"');
  });

  it("змінюється лише кількість тижнів: вікно прямо каже, що семестр змінити не можна, і не має вибору семестру", () => {
    expect(html).toContain("Семестр змінити не можна");
    expect(html).not.toContain("listbox");
    expect(html).not.toContain("Семестр сесії");
  });
});

describe("WeeksEditor", () => {
  it("без slot нічого не рендерить (інші сторінки, де шапка не має місця для олівця)", () => {
    expect(wrap(<WeeksEditor slot={null} period={period} revision={1} onChanged={() => {}} />)).toBe("");
  });
});
