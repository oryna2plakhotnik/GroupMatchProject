import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import DuplicateResolution from "./DuplicateResolution";

// Рендер у рядок (середовище node, без jsdom): початковий стан блоку. Клік і стан мутації перевіряються вручну.

function render(): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DuplicateResolution
        cluster={{ name: "1", groupIds: ["a", "b"] }}
        disciplineName="Математична статистика"
        revision={3}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("DuplicateResolution", () => {
  it("показує назву групи й дві кнопки рішення з доступними підписами", () => {
    const html = render();
    expect(html).toContain("Група 1");
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("Це та сама група");
    expect(html).toContain("Це різні групи");
    expect(html).toContain('aria-label="Це та сама група 1, Математична статистика"');
    expect(html).toContain('aria-label="Це різні групи 1, Математична статистика"');
  });

  it("у початковому стані кнопки активні, помилки немає", () => {
    const html = render();
    expect(html).not.toContain("disabled=\"\"");
    expect(html).not.toContain('role="alert"');
  });
});
