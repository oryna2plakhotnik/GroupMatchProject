import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CloseDecision } from "../lib/closeDecision";
import UnsavedChangesDialog from "./UnsavedChangesDialog";

// Діалог незбережених змін: безпечна дія «Залишитися» перша й має початковий фокус, небезпечна — «Відхилити зміни».
// Діалог не обіцяє відкату того, що вже збережено на сервері (створена група).

type Confirm = Extract<CloseDecision, { kind: "confirm" }>;
const confirm: Confirm = {
  kind: "confirm",
  title: "Скасувати незбережені зміни?",
  message: "Введені дані не буде збережено.",
  createdGroupNotice: null,
};

const render = (decision: Confirm | null, labels: string[] = []) =>
  renderToStaticMarkup(<UnsavedChangesDialog decision={decision} labels={labels} onStay={() => {}} onDiscard={() => {}} />);

describe("UnsavedChangesDialog", () => {
  it("alertdialog із заголовком і повідомленням", () => {
    const html = render(confirm);
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain("Скасувати незбережені зміни?");
    expect(html).toContain("Введені дані не буде збережено.");
  });

  it("«Залишитися» — перша дія, «Відхилити зміни» — друга", () => {
    const html = render(confirm);
    expect(html.indexOf(">Залишитися<")).toBeGreaterThan(-1);
    expect(html.indexOf(">Залишитися<")).toBeLessThan(html.indexOf(">Відхилити зміни<"));
  });

  it("перелічує форми, чиї зміни буде втрачено", () => {
    const html = render(confirm, ["Нова назва групи 1", "Кількість тижнів"]);
    expect(html).toContain("Нова назва групи 1");
    expect(html).toContain("Кількість тижнів");
  });

  it("пояснення про створену групу показується, коли воно є", () => {
    const html = render({ ...confirm, createdGroupNotice: "Групу уже збережено на сервері." });
    expect(html).toContain("Групу уже збережено на сервері.");
  });

  it("без рішення вмісту немає", () => {
    const html = render(null);
    expect(html).not.toContain("Скасувати незбережені зміни?");
    expect(html).not.toContain("Відхилити зміни");
  });
});
