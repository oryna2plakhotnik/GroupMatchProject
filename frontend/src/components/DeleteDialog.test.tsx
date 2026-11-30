import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import DeleteDialog from "./DeleteDialog";

const groups = [{ id: "g1", name: "1" }, { id: "g2", name: "2" }] as unknown as GroupDTO[];
const lessons = [
  { id: "p1", type: "PRACTICE", groupIds: ["g1"] },
  { id: "shared", type: "PRACTICE", groupIds: ["g1", "g2"] },
] as unknown as LessonDTO[];

const render = (target: Parameters<typeof DeleteDialog>[0]["target"]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteDialog target={target} groups={groups} lessons={lessons} revision={1} onChanged={() => {}} onClose={() => {}} />
    </QueryClientProvider>,
  );

describe("DeleteDialog: наслідки беруться зі свіжих даних за id", () => {
  it("група: перелік наслідків за її id", () => {
    const html = render({ kind: "group", groupId: "g1" });
    expect(html).toContain("Видалити групу 1?");
    expect(html).toContain("лише цієї групи: 1");
  });
  it("спільне практичне: попередження, що видалення стосується всіх груп", () => {
    const html = render({ kind: "lesson", lessonId: "shared", label: "практичне, Вт 10:00" });
    expect(html).toContain("спільне для кількох груп");
  });
  it("власне практичне такого попередження не має", () => {
    expect(render({ kind: "lesson", lessonId: "p1", label: "практичне" })).not.toContain("спільне для кількох груп");
  });
});
