import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CheckLayout from "./CheckLayout";

// PR-A: розкладка V2 — деталі вибраної дисципліни зліва, перелік справа (як календар на /result). Порядок у DOM
// збігається з візуальним, щоб Tab ішов від деталей до переліку; на вузьких екранах перелік лишається згорнутим блоком
// над деталями (наявна поведінка).

const render = () =>
  renderToStaticMarkup(
    <CheckLayout mobileList={<p>МОБІЛЬНИЙ</p>} detail={<p>ДЕТАЛІ</p>} desktopList={<p>ПЕРЕЛІК</p>} />,
  );

describe("CheckLayout", () => {
  it("порядок у DOM: згорнутий перелік (вузькі екрани) → деталі → перелік (desktop)", () => {
    const html = render();
    expect(html.indexOf("МОБІЛЬНИЙ")).toBeGreaterThanOrEqual(0);
    expect(html.indexOf("МОБІЛЬНИЙ")).toBeLessThan(html.indexOf("ДЕТАЛІ"));
    expect(html.indexOf("ДЕТАЛІ")).toBeLessThan(html.indexOf("ПЕРЕЛІК"));
  });

  it("на lg: деталі в першій колонці, перелік (320 px) у другій, в одному рядку", () => {
    const html = render();
    expect(html).toContain("lg:grid-cols-[minmax(0,1fr)_320px]");
    expect(html).toMatch(/<div[^>]*lg:col-start-1[^>]*lg:row-start-1[^>]*><p>ДЕТАЛІ/);
    expect(html).toMatch(/<div[^>]*lg:col-start-2[^>]*lg:row-start-1[^>]*><p>ПЕРЕЛІК/);
  });

  it("перелік desktop прихований на вузьких екранах", () => {
    const html = render();
    expect(html).toMatch(/<div[^>]*class="[^"]*\bhidden\b[^"]*lg:block[^"]*"[^>]*><p>ПЕРЕЛІК/);
  });

  it("права колонка без прокрутки й без закріплення: видно весь перелік, далі сторінка прокручується сама", () => {
    const html = render();
    expect(html).not.toContain("overflow-y-auto");
    expect(html).not.toContain("sticky");
    expect(html).not.toContain("max-h-");
  });
});
