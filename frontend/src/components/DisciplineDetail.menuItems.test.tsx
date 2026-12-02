import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DisciplineDTO, GroupDTO, LessonDTO } from "../api";
import type { MenuItem } from "../ui/Menu";

// Рев'ю #206, п. 2: закрите меню не рендерить пунктів, тому розмітка не доводить, що «Видалити групу» й «Видалити
// заняття» лишилися доступними. Тут підміняємо Menu й перевіряємо пункти, які DisciplineDetail йому передає.

const captured: { label: string; items: MenuItem[] }[] = [];

vi.mock("../ui/Menu", () => ({
  default: ({ label, items }: { label: string; items: MenuItem[] }) => {
    captured.push({ label, items });
    return null;
  },
}));

const { default: DisciplineDetail } = await import("./DisciplineDetail");

const clean = { sources: [], addedManually: false, manuallyEditedFields: [] };
const discipline = {
  id: "d1",
  name: "Алгебра",
  type: "MANDATORY",
  semester: "AUTUMN",
  status: "NEEDS_CONFIRMATION",
  dataComplete: false,
  provenance: clean,
} as unknown as DisciplineDTO;
const lesson = (id: string, type: string) =>
  ({
    id,
    disciplineId: "d1",
    type,
    day: 2,
    startTime: "10:00",
    endTime: "11:20",
    weeks: [1],
    groupIds: ["g1"],
    room: null,
    teacher: null,
    calendarPlacement: { status: "PLACED", reasons: [] },
    provenance: clean,
  }) as unknown as LessonDTO;
const group = {
  id: "g1",
  name: "1",
  status: "INCOMPLETE",
  lessonIds: ["p1", "lec"],
  provenance: clean,
} as unknown as GroupDTO;

function render() {
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DisciplineDetail
        discipline={discipline}
        groups={[group]}
        lessons={[lesson("p1", "PRACTICE"), lesson("lec", "LECTURE")]}
        candidates={[]}
        courses={[]}
        files={[]}
        unresolved={[]}
        revision={1}
        weekLimit={14}
        onChanged={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("DisciplineDetail: пункти меню дій", () => {
  beforeEach(() => {
    captured.length = 0;
  });

  it("меню групи має доступний пункт «Видалити групу»", () => {
    render();
    const menu = captured.find((m) => m.label === "Дії з групою 1: Алгебра");
    const del = menu?.items.find((i) => i.label === "Видалити групу");
    expect(del).toBeDefined();
    expect(del?.disabledReason).toBeUndefined();
    expect(typeof del?.onSelect).toBe("function");
  });

  it("меню кожного заняття має доступний пункт «Видалити заняття»", () => {
    render();
    const menus = captured.filter((m) => m.label.startsWith("Дії із заняттям"));
    expect(menus).toHaveLength(2);
    for (const m of menus) {
      const del = m.items.find((i) => i.label === "Видалити заняття");
      expect(del).toBeDefined();
      expect(del?.disabledReason).toBeUndefined();
      expect(typeof del?.onSelect).toBe("function");
    }
  });
});
