import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AnalysisWaiting from "./AnalysisWaiting";

// Екран очікування (epics/05 §6.2): без відсотків і «виконаних етапів»; холодний старт окремо від обчислення.

const text = (html: string) => html.replace(/<[^>]*>/g, " ");

describe("AnalysisWaiting", () => {
  it("під час обчислення: лічильник «Минуло: N с» і «Обчислення обмежене 15 секундами»", () => {
    const html = renderToStaticMarkup(<AnalysisWaiting phase="RUNNING" elapsedSeconds={4} />);
    expect(html).toContain('role="status"');
    expect(text(html)).toMatch(/Минуло:\s*4\s*с/);
    expect(html).toContain("Обчислення обмежене 15 секундами");
    expect(html).not.toContain("Сервер запускається");
  });

  it("холодний старт: «Сервер запускається», без лічильника обчислення", () => {
    const html = renderToStaticMarkup(<AnalysisWaiting phase="STARTING" elapsedSeconds={0} />);
    expect(html).toContain("Сервер запускається");
    expect(html).not.toContain("Минуло");
  });

  it("довге очікування позначається, але не як помилка чи зупинка", () => {
    const html = renderToStaticMarkup(<AnalysisWaiting phase="RUNNING" elapsedSeconds={40} />);
    expect(html).toContain("триває довше, ніж зазвичай");
  });

  it("без відсотків і progressbar", () => {
    const html = renderToStaticMarkup(<AnalysisWaiting phase="RUNNING" elapsedSeconds={4} />);
    expect(text(html)).not.toMatch(/\d\s*%/);
    expect(html).not.toContain('role="progressbar"');
  });
});
