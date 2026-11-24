import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, MappingCandidateDTO, ScheduleCourseDTO } from "../api";
import MappingBlock from "./MappingBlock";

// Рендер у рядок (середовище node, без jsdom): початковий стан блоку. Клік «Підтвердити» і стан мутації
// перевіряються вручну (Епік 4 §11, ручна перевірка).

const discipline = { id: "d1", name: "Статистичні основи веб-аналітики" } as unknown as DisciplineDTO;
const courses: ScheduleCourseDTO[] = [
  { id: "c1", fileId: "f1", name: "Статистичні основи веб аналітики", location: "рядок 5" },
  { id: "c2", fileId: "f1", name: "Статистичні основи веб-аналітики", location: "рядок 9" },
];
const exact: MappingCandidateDTO = { disciplineId: "d1", courseRecordIds: ["c2"], matchKind: "EXACT" };
const approximate: MappingCandidateDTO = { disciplineId: "d1", courseRecordIds: ["c1"], matchKind: "APPROXIMATE" };

function render(candidates: MappingCandidateDTO[]): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MappingBlock discipline={discipline} candidates={candidates} courses={courses} revision={3} onChanged={() => {}} />
    </QueryClientProvider>,
  );
}

describe("MappingBlock", () => {
  it("кожен кандидат має власну кнопку підтвердження, EXACT перед APPROXIMATE", () => {
    const html = render([approximate, exact]);
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html.match(/>Підтвердити відповідник</g)).toHaveLength(2);
    expect(html.indexOf("Точний збіг назви")).toBeLessThan(html.indexOf("Схожа назва"));
  });

  it("показує назви курсів розкладу, щоб студент бачив, що саме підтверджує", () => {
    const html = render([exact, approximate]);
    expect(html).toContain("Статистичні основи веб-аналітики");
    expect(html).toContain("Статистичні основи веб аналітики");
  });

  it("не вдає, що відповідник підтверджено або рекомендовано", () => {
    const html = render([exact, approximate]).toLowerCase();
    expect(html).not.toContain("рекоменд");
    expect(html).not.toContain("підтверджено автоматично");
    expect(html).toContain("не підтверджуються автоматично");
  });

  it("кнопки доступні одразу (мутація ще не запущена)", () => {
    expect(render([exact])).not.toContain('disabled=""');
  });

  it("без кандидатів кнопок немає", () => {
    expect(render([])).not.toContain("Підтвердити відповідник");
  });

  it("кандидат іншої дисципліни не показується", () => {
    const other: MappingCandidateDTO = { disciplineId: "d2", courseRecordIds: ["c1"], matchKind: "EXACT" };
    expect(render([other])).not.toContain("Підтвердити відповідник");
  });
});
