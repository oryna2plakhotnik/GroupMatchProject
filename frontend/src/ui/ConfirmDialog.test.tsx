import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ConfirmDialog from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  it("кожен діалог має власний унікальний id заголовка й aria-labelledby", () => {
    const html = renderToStaticMarkup(
      <>
        <ConfirmDialog open={false} title="Перший" confirmLabel="Ок" onConfirm={() => {}} onCancel={() => {}}>
          a
        </ConfirmDialog>
        <ConfirmDialog open={false} title="Другий" confirmLabel="Ок" onConfirm={() => {}} onCancel={() => {}}>
          b
        </ConfirmDialog>
      </>,
    );
    const labelled = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    expect(labelled).toHaveLength(2);
    expect(new Set(labelled).size).toBe(2);
    for (const id of labelled) expect(html).toContain(`id="${id}"`);
  });
});
