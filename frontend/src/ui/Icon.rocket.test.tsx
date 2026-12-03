import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Icon from "./Icon";

// Іконка ракети для блоку демо на старті: контурна, декоративна (aria-hidden), як решта іконок.
describe("Icon: rocket", () => {
  const html = renderToStaticMarkup(<Icon name="rocket" size={20} />);

  it("малює контур (кілька <path>), а не порожній svg", () => {
    expect((html.match(/<path/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it("декоративна, розмір із пропса", () => {
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('width="20"');
  });
});
