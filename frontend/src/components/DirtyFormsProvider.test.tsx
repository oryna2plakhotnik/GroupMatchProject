import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GuardedModal from "./GuardedModal";
import { DirtyFormsProvider, useDirtyForm, useRequestLeave } from "./DirtyFormsProvider";

// Рендер у рядок. Без провайдера хуки нічого не роблять: ізольовані компоненти (і їхні тести) працюють як раніше.
// Поведінку реєстру й рішень перевіряють чисті тести lib/dirtyForms.test.ts і lib/closeDecision.test.ts;
// взаємодію (клік, фокус, діалог) — ручний чекліст PR. Провайдер читає стан мутацій (useBusy), тож потребує QueryClientProvider.

const wrap = (node: ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

describe("useRequestLeave без провайдера", () => {
  it("виконує дію одразу", () => {
    let ran = false;
    function Probe() {
      const leave = useRequestLeave();
      leave(() => {
        ran = true;
      });
      return null;
    }
    renderToStaticMarkup(<Probe />);
    expect(ran).toBe(true);
  });
});

describe("useDirtyForm без провайдера", () => {
  it("не падає й нічого не рендерить", () => {
    function Probe() {
      useDirtyForm({ dirty: true, label: "Форма" });
      return <p>ok</p>;
    }
    expect(renderToStaticMarkup(<Probe />)).toBe("<p>ok</p>");
  });
});

describe("DirtyFormsProvider", () => {
  it("показує вміст і готовий діалог незбережених змін (закритий, без тексту)", () => {
    const html = wrap(
      <DirtyFormsProvider>
        <p>Сторінка</p>
      </DirtyFormsProvider>,
    );
    expect(html).toContain("Сторінка");
    expect(html).not.toContain("Скасувати незбережені зміни?");
  });
});

describe("GuardedModal", () => {
  const render = (open: boolean) =>
    wrap(
      <DirtyFormsProvider>
        <GuardedModal open={open} title="Додати заняття" subtitle="Методи" onClose={() => {}}>
          <p>Форма</p>
        </GuardedModal>
      </DirtyFormsProvider>,
    );

  it("відкрите: заголовок і форма", () => {
    const html = render(true);
    expect(html).toContain("Додати заняття");
    expect(html).toContain("Форма");
  });

  it("закрите: форми немає в розмітці", () => {
    expect(render(false)).not.toContain("Форма");
  });
});
