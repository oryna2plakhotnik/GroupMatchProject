import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useRef } from "react";
import { useElementHeight } from "../../lib/useElementHeight";
import StickyTop from "./StickyTop";

// Рев'ю PR #201 №15: хук і обгортка вимірюють висоту лише в браузері; на сервері й до вимірювання вони безпечні.
function Height() {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref}>{useElementHeight(ref)}</div>;
}

describe("StickyTop і useElementHeight до вимірювання", () => {
  it("useElementHeight без вимірювання повертає 0", () => {
    expect(renderToStaticMarkup(<Height />)).toBe("<div>0</div>");
  });

  it("StickyTop до вимірювання ставить top = topOffset і закріплює лише на широкому екрані (lg:sticky)", () => {
    const html = renderToStaticMarkup(<StickyTop topOffset={40}>вміст</StickyTop>);
    expect(html).toContain("top:40px");
    expect(html).toContain("lg:sticky");
    expect(html).toContain("вміст");
  });
});
