import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import Button from "../ui/Button";
import { DuplicateResolutionView } from "./DuplicateResolution";

// Без jsdom (епік 6, §6.9): подання — чиста функція від props, тож клік перевіряється викликом `onClick` знайденої
// кнопки, а стани очікування й помилки — рендером у рядок. Запит і мутацію перевіряє duplicates.test.ts.

const cluster = { name: "1", groupIds: ["a", "b"] };
const base = {
  cluster,
  disciplineName: "Математична статистика",
  pendingDecision: null,
  error: null,
  disabled: false,
};

function buttons(node: ReactNode): ReactElement<{ onClick: () => void; "aria-label": string }>[] {
  const found: ReactElement<{ onClick: () => void; "aria-label": string }>[] = [];
  const visit = (n: ReactNode) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!isValidElement<{ children?: ReactNode }>(n)) return;
    if (n.type === Button) found.push(n as ReactElement<{ onClick: () => void; "aria-label": string }>);
    visit(n.props.children);
  };
  visit(node);
  return found;
}

describe("DuplicateResolutionView", () => {
  it("кнопки передають рішення MERGE_SAME і KEEP_DISTINCT", () => {
    const onDecide = vi.fn();
    const [same, distinct] = buttons(DuplicateResolutionView({ ...base, onDecide }));
    same.props.onClick();
    distinct.props.onClick();
    expect(onDecide.mock.calls).toEqual([["MERGE_SAME"], ["KEEP_DISTINCT"]]);
  });

  it("пояснює, що «та сама група» обʼєднає записи, а «різні групи» лишить їх окремими", () => {
    const html = renderToStaticMarkup(<DuplicateResolutionView {...base} onDecide={() => {}} />);
    expect(html).toContain(">Це та сама група<");
    expect(html).toContain(">Це різні групи<");
    expect(html).toContain("обʼєднаються в одну");
    expect(html).toContain("однакові заняття буде показано один раз");
    expect(html).toContain("лишаться окремими");
    expect(html).not.toContain("не обʼєднуються");
  });

  it("під час запиту блокує обидві кнопки й показує завантаження лише на натиснутій", () => {
    const html = renderToStaticMarkup(
      <DuplicateResolutionView {...base} pendingDecision="KEEP_DISTINCT" onDecide={() => {}} />,
    );
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    const [same, distinct] = html.split("<button").slice(1);
    expect(same).not.toContain("animate-spin");
    expect(distinct).toContain("animate-spin");
  });

  it("блокує кнопки, поки застосунок зайнятий іншою дією", () => {
    const html = renderToStaticMarkup(<DuplicateResolutionView {...base} disabled onDecide={() => {}} />);
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it("показує помилку сервера через ErrorNote", () => {
    const error = new ApiError("Рішення можливе лише для груп з різних файлів.", 422, "VALIDATION_FAILED");
    const html = renderToStaticMarkup(<DuplicateResolutionView {...base} error={error} onDecide={() => {}} />);
    expect(html).toContain("Рішення можливе лише для груп з різних файлів.");
  });
});
