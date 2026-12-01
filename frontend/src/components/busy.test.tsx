import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DisciplineDTO, GroupDTO, InputDTO, MappingCandidateDTO, ScheduleCourseDTO } from "../api";
import AttendanceButton from "./AttendanceButton";
import DisciplineEditForm from "./DisciplineEditForm";
import GroupConfirmButton from "./GroupConfirmButton";
import InpUpload from "./InpUpload";
import LessonForm from "./LessonForm";
import MappingBlock from "./MappingBlock";
import PlanListConfirm from "./PlanListConfirm";
import ScheduleUpload from "./ScheduleUpload";

// Поки виконується будь-яка мутація (запит + оновлення даних), дії форм на /check заблоковані (`useBusy`),
// але кнопки лишаються в фокусі: `aria-disabled`, а не нативний `disabled` (US-08, #109).

function busyClient(): QueryClient {
  const client = new QueryClient();
  void client
    .getMutationCache()
    .build(client, { mutationFn: () => new Promise<void>(() => {}) })
    .execute(undefined);
  return client;
}

const render = (ui: ReactElement, client = busyClient()) =>
  renderToStaticMarkup(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

const noop = () => {};
const provenance = { sources: [], addedManually: false, manuallyEditedFields: [] };
const discipline = {
  id: "d1",
  name: "Алгебра",
  type: "MANDATORY",
  semester: "AUTUMN",
  status: "NEEDS_CONFIRMATION",
  dataComplete: false,
  provenance,
} as unknown as DisciplineDTO;
const group = { id: "g1", name: "1", status: "INCOMPLETE", lessonIds: [], provenance } as unknown as GroupDTO;

describe("кнопки, що тримають фокус, під час мутації", () => {
  const cases: [string, ReactElement][] = [
    ["GroupConfirmButton", <GroupConfirmButton group={group} disciplineName="Алгебра" revision={1} onChanged={noop} />],
    ["AttendanceButton", <AttendanceButton discipline={discipline} revision={1} onChanged={noop} />],
    [
      "PlanListConfirm",
      <PlanListConfirm
        data={{ disciplines: [], groups: [], issues: [], files: [] } as unknown as InputDTO}
        revision={1}
        onChanged={noop}
      />,
    ],
    ["LessonForm (додати заняття)", <LessonForm disciplineId="d1" groups={[]} revision={1} weekLimit={14} onChanged={noop} />],
  ];

  it.each(cases)("%s: aria-disabled, без нативного disabled", (_name, ui) => {
    const html = render(ui);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it("без мутацій кнопки активні", () => {
    for (const [, ui] of cases) expect(render(ui, new QueryClient())).not.toContain('aria-disabled="');
  });

  it("DisciplineEditForm: поля типу й семестру не стають нативно disabled", () => {
    const html = render(
      <DisciplineEditForm discipline={discipline} sessionSemester="AUTUMN" revision={1} onChanged={noop} />,
    );
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });
});

describe("форми, що раніше не читали useBusy", () => {
  it("MappingBlock: підтвердження відповідника заблоковане під час чужої мутації", () => {
    const candidates: MappingCandidateDTO[] = [{ disciplineId: "d1", courseRecordIds: ["c1"], matchKind: "EXACT" }];
    const courses: ScheduleCourseDTO[] = [{ id: "c1", fileId: "f1", name: "Алгебра", location: "рядок 2" }];
    const html = render(
      <MappingBlock discipline={discipline} candidates={candidates} courses={courses} revision={1} onChanged={noop} />,
    );
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it("MappingBlock без мутацій активний", () => {
    const candidates: MappingCandidateDTO[] = [{ disciplineId: "d1", courseRecordIds: ["c1"], matchKind: "EXACT" }];
    const courses: ScheduleCourseDTO[] = [{ id: "c1", fileId: "f1", name: "Алгебра", location: "рядок 2" }];
    const html = render(
      <MappingBlock discipline={discipline} candidates={candidates} courses={courses} revision={1} onChanged={noop} />,
      new QueryClient(),
    );
    expect(html).not.toContain('aria-disabled="');
  });

  it("InpUpload і ScheduleUpload: вибір файлу позначено aria-busy під час чужої мутації", () => {
    const inp = render(<InpUpload file={undefined} revision={1} onChanged={noop} />);
    const schedules = render(<ScheduleUpload files={[]} revision={1} inpReady onChanged={noop} />);
    for (const html of [inp, schedules]) {
      expect(html).toContain('aria-disabled="true"');
      expect(html).not.toContain('disabled=""');
    }
  });
});
