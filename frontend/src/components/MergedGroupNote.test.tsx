import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Button from "../ui/Button";
import { MergedGroupNoteView } from "./MergedGroupNote";

// Без jsdom: подання — чиста функція від props (див. DuplicateResolution.view.test.tsx).

const base = {
  groupName: "1",
  disciplineName: "Математична статистика",
  sourceCount: 2,
  pending: false,
  error: null,
  disabled: false,
};

function button(node: ReactNode): ReactElement<{ onClick: () => void }> | null {
  if (Array.isArray(node)) return node.map(button).find(Boolean) ?? null;
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === Button) return node as ReactElement<{ onClick: () => void }>;
  return button(node.props.children);
}

describe("MergedGroupNoteView", () => {
  it("каже, з скількох файлів обʼєднано групу, і пропонує розʼєднати", () => {
    const html = renderToStaticMarkup(<MergedGroupNoteView {...base} onSplit={() => {}} />);
    expect(html).toContain("Обʼєднано записи з 2 файлів");
    expect(html).toContain(">Це різні групи<");
    expect(html).toContain('aria-label="Це різні групи 1, Математична статистика"');
  });

  it("кнопка викликає розʼєднання", () => {
    const onSplit = vi.fn();
    button(MergedGroupNoteView({ ...base, onSplit }))?.props.onClick();
    expect(onSplit).toHaveBeenCalledTimes(1);
  });

  it("під час запиту кнопку заблоковано", () => {
    const html = renderToStaticMarkup(<MergedGroupNoteView {...base} pending onSplit={() => {}} />);
    expect(html).toContain('disabled=""');
  });

  it("показує помилку сервера", () => {
    const html = renderToStaticMarkup(<MergedGroupNoteView {...base} error={new Error("x")} onSplit={() => {}} />);
    expect(html).toContain('role="alert"');
  });
});
