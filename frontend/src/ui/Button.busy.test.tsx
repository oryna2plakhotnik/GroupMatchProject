import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Button from "./Button";

// Кнопка, що тримає фокус, не стає нативно `disabled` (фокус губиться): вона `aria-disabled` і не реагує на клік.
describe("Button: busy і loading", () => {
  it("busy → aria-disabled без нативного disabled", () => {
    const html = renderToStaticMarkup(<Button busy>Дія</Button>);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it("loading теж лишає кнопку в фокусі: aria-disabled, не disabled", () => {
    const html = renderToStaticMarkup(<Button loading>Дія</Button>);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it("звичайна кнопка без aria-disabled; disabled лишається нативним", () => {
    expect(renderToStaticMarkup(<Button>Дія</Button>)).not.toContain('aria-disabled="');
    expect(renderToStaticMarkup(<Button disabled>Дія</Button>)).toContain('disabled=""');
  });
});
