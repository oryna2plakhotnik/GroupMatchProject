import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AddDisciplineForm from "./AddDisciplineForm";

// Те саме, що рев'ю PR #191: поки виконується збереження, «Скасувати» не закриває форму (запит усе одно пройшов би).
const buttonWith = (html: string, text: string) => html.split("<button").find((part) => part.includes(`>${text}`)) ?? "";

function busyClient(): QueryClient {
  const client = new QueryClient();
  void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>(() => {}) }).execute(undefined);
  return client;
}

describe("AddDisciplineForm: «Скасувати» під час збереження", () => {
  it("під час мутації — aria-disabled", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={busyClient()}>
        <AddDisciplineForm revision={1} onChanged={() => {}} defaultOpen />
      </QueryClientProvider>,
    );
    expect(buttonWith(html, "Скасувати")).toContain('aria-disabled="true"');
  });

  it("без мутацій — активне", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <AddDisciplineForm revision={1} onChanged={() => {}} defaultOpen />
      </QueryClientProvider>,
    );
    expect(buttonWith(html, "Скасувати")).not.toContain('aria-disabled="');
  });
});
