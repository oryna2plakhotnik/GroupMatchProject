import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import DeleteDialog from "./DeleteDialog";

// Видалення групи чи заняття — небезпечна дія: діалог має семантику alertdialog, доступну назву й безпечну дію першою.

const groups = [{ id: "g1", name: "1" }] as unknown as GroupDTO[];
const lessons = [{ id: "p1", type: "PRACTICE", groupIds: ["g1"] }] as unknown as LessonDTO[];

const render = (target: Parameters<typeof DeleteDialog>[0]["target"]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteDialog target={target} groups={groups} lessons={lessons} revision={1} onChanged={() => {}} onClose={() => {}} />
    </QueryClientProvider>,
  );

describe("DeleteDialog: доступність", () => {
  it("група: alertdialog із назвою «Видалити групу 1?» й описом наслідків", () => {
    const html = render({ kind: "group", groupId: "g1" });
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain("Видалити групу 1?");
    expect(html).toMatch(/aria-describedby="[^"]+"/);
  });

  it("заняття: alertdialog із назвою «Видалити заняття?»", () => {
    const html = render({ kind: "lesson", lessonId: "p1", label: "практичне, Вт 10:00" });
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain("Видалити заняття?");
  });

  it("безпечна дія «Скасувати» перша; небезпечна називається «Видалити»", () => {
    const html = render({ kind: "group", groupId: "g1" });
    expect(html.indexOf(">Скасувати<")).toBeLessThan(html.indexOf(">Видалити<"));
  });
});
