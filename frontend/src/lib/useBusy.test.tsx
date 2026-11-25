import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useBusy } from "./useBusy";

function Probe() {
  return <span>{useBusy() ? "busy" : "idle"}</span>;
}

const html = (client: QueryClient) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );

describe("useBusy", () => {
  it("без активних мутацій повертає false", () => {
    expect(html(new QueryClient())).toContain("idle");
  });

  it("поки мутація виконується (очікує на оновлення даних), повертає true", () => {
    const client = new QueryClient();
    // Мутація, що не завершується: так виглядає запит разом із наступним оновленням даних сесії.
    void client
      .getMutationCache()
      .build(client, { mutationFn: () => new Promise<void>(() => {}) })
      .execute(undefined);
    expect(html(client)).toContain("busy");
  });
});
