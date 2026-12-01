import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO, LessonDTO } from "../api";
import GroupRenameForm from "./GroupRenameForm";
import LessonForm from "./LessonForm";

// Рев'ю PR #191: поки виконується збереження, «Скасувати» не закриває форму (запит усе одно міг би пройти).
function busyClient(): QueryClient {
  const client = new QueryClient();
  void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>(() => {}) }).execute(undefined);
  return client;
}

const buttonWith = (html: string, text: string) =>
  html.split("<button").find((part) => part.includes(`>${text}<`) || part.includes(`>${text}`)) ?? "";

const group = { id: "g1", name: "1" } as unknown as GroupDTO;
const lesson = {
  id: "l1",
  disciplineId: "d1",
  type: "PRACTICE",
  day: 2,
  startTime: "10:00",
  endTime: "11:20",
  weeks: [1],
  groupIds: ["g1"],
} as unknown as LessonDTO;

describe("«Скасувати» під час збереження", () => {
  it("GroupRenameForm: aria-disabled, поки триває мутація", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={busyClient()}>
        <GroupRenameForm group={group} revision={1} onChanged={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    expect(buttonWith(html, "Скасувати")).toContain('aria-disabled="true"');
  });

  it("GroupRenameForm без мутацій: «Скасувати» активне", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <GroupRenameForm group={group} revision={1} onChanged={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    expect(buttonWith(html, "Скасувати")).not.toContain('aria-disabled="');
  });

  it("LessonForm (редагування): aria-disabled, поки триває мутація", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={busyClient()}>
        <LessonForm lesson={lesson} disciplineId="d1" groups={[group]} revision={1} weekLimit={14} onChanged={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    expect(buttonWith(html, "Скасувати")).toContain('aria-disabled="true"');
  });
});
