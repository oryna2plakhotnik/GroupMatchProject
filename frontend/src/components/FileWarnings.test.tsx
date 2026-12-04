import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { FileDTO } from "../api";
import InpUpload from "./InpUpload";
import ScheduleUpload from "./ScheduleUpload";

// /add: попередження опрацювання — компактні рядки в рамці токенів попередження, як причина помилки в неопрацьованих
// файлів: без заголовка «Під час опрацювання є попередження» і без місця в файлі «(Аркуш 1, рядок 23)».

const warnings: FileDTO["warnings"] = [
  { code: "MISSING_FIELD", message: "Не визначено: тижні. Уточніть на кроці перевірки.", recordIds: [], location: "Аркуш 1, рядок 23" },
  { code: "MISSING_FIELD", message: "Не визначено: час. Уточніть на кроці перевірки.", recordIds: [], location: "Аркуш 1, рядок 31" },
];

const base: FileDTO = {
  id: "1",
  filename: "demo.xlsx",
  sourceType: "SCHEDULE",
  format: "XLSX",
  generation: 1,
  status: "PROCESSED_WITH_WARNINGS",
  periodConfirmed: true,
  warnings,
  error: null,
};

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
const schedule = wrap(<ScheduleUpload files={[base]} revision={1} inpReady onChanged={() => {}} />);
const inp = wrap(
  <InpUpload file={{ ...base, sourceType: "INP", format: "PDF", filename: "inp.pdf" }} revision={1} onChanged={() => {}} />,
);

describe.each([
  ["розклад", schedule],
  ["ІНП", inp],
])("попередження опрацювання: %s", (_name, html) => {
  it("без заголовка «Під час опрацювання є попередження»", () => {
    expect(html).not.toContain("Під час опрацювання є попередження");
  });

  it("без місця в файлі: ні «Аркуш», ні «рядок»", () => {
    expect(html).not.toContain("Аркуш 1");
    expect(html).not.toContain("рядок 23");
  });

  it("кожне попередження — окремий компактний рядок у рамці токенів попередження, як причина помилки", () => {
    expect(html).toMatch(/<p[^>]*border-warn-bd[^>]*text-warn-fg[^>]*>\s*Не визначено: тижні\. Уточніть на кроці перевірки\.<\/p>/);
    expect(html).toMatch(/<p[^>]*border-warn-bd[^>]*text-warn-fg[^>]*>\s*Не визначено: час\. Уточніть на кроці перевірки\.<\/p>/);
  });

  it("не залишає великого блоку-сповіщення зі списком", () => {
    expect(html).not.toContain("list-disc");
  });
});
