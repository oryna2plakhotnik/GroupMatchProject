import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SaveNote } from "../../report/reportFlow";
import resultPage from "../../pages/ResultPage.tsx?raw";
import ReportNotice from "./ReportNotice";

// Баг: після завантаження звіту зелене повідомлення наповзало на нижню межу шапки. Банер був `absolute` над індикатором
// кроків і покладався на проміжок між шапкою й Stepper, якого після вирівнювання Stepper (h1 після нього) залишилося
// лише 24–32 px. Тепер банер у потоці одразу під індикатором: ніщо не перекривається за будь-якої ширини екрана,
// довгий текст переноситься, відступи такі самі, як між усіма блоками сторінки (space-y-6).

const render = (note: SaveNote) => renderToStaticMarkup(<ReportNotice note={note} onDismiss={() => {}} />);
const notes: SaveNote[] = [
  { tone: "ok", text: "HTML-звіт завантажено" },
  { tone: "warn", text: "Результат оновився — перегляньте його й збережіть ще раз" },
  { tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." },
];
const rootClass = (html: string) => html.match(/^<div[^>]*class="([^"]*)"/)?.[1] ?? "";

describe("ReportNotice: розташування", () => {
  it.each(notes)("$tone: у звичайному потоці, без absolute/fixed і від'ємних зсувів", (note) => {
    const cls = rootClass(render(note));
    expect(cls).not.toMatch(/\b(absolute|fixed|sticky)\b|bottom-full|top-full|-m[tby]-|\bmb-\[|\bmt-\[/);
  });

  it("усі типи сповіщень мають однакову геометрію: різняться лише токени кольору", () => {
    const strip = (cls: string) =>
      cls
        .split(/\s+/)
        .filter((c) => !/^(border|bg|text)-(ok|warn|err)-/.test(c))
        .sort();
    const [ok, warn, err] = notes.map((n) => strip(rootClass(render(n))));
    expect(warn).toEqual(ok);
    expect(err).toEqual(ok);
  });

  it("довгий текст переноситься, а кнопка закриття не стискається", () => {
    const html = render(notes[1]!);
    expect(html).toMatch(/<span class="min-w-0 flex-1">/);
    expect(html).toMatch(/<button[^>]*class="[^"]*shrink-0/);
  });
});

describe("ResultPage: місце банера", () => {
  it("банер стоїть у потоці одразу після Stepper, а не в абсолютній обгортці над ним", () => {
    const stepper = resultPage.indexOf("<Stepper current={4}");
    const notice = resultPage.indexOf("<ReportNotice");
    expect(stepper).toBeGreaterThan(-1);
    expect(notice).toBeGreaterThan(stepper);
    // Між Stepper і банером немає ні закриття сторінки, ні іншого блоку, окрім умови показу.
    expect(resultPage.slice(stepper, notice)).not.toMatch(/<(div|h1|Alert|ResultView)/);
    expect(resultPage.slice(stepper - 200, notice + 200)).not.toContain('className="relative"');
  });

  it("Stepper лишається першим у контейнері (його розташування не залежить від банера)", () => {
    const stepper = resultPage.indexOf("<Stepper current={4}");
    expect(resultPage.slice(stepper - 200, stepper)).not.toContain("sr-only");
  });
});

describe("повідомлення про успіх", () => {
  it("коротке: «HTML-звіт завантажено», без додаткового тексту", () => {
    const html = render(notes[0]!);
    expect(html).toContain("HTML-звіт завантажено");
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/збережено на ваш пристрій|Звіт завантажено/);
  });
});
