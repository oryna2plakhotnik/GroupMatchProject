import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ConfirmDialog from "../ui/ConfirmDialog";
import { useBusy } from "./useBusy";

function Probe() {
  return <span>{useBusy() ? "busy" : "idle"}</span>;
}
function Pending() {
  useMutation({ mutationFn: async () => {} });
  return null;
}

describe("useBusy", () => {
  it("без активних мутацій повертає false", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Pending />
        <Probe />
      </QueryClientProvider>,
    );
    expect(html).toContain("idle");
  });
});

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
