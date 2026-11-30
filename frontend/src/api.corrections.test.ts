import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// 8.3: виправлення й видалення груп і занять (api.md: PATCH/DELETE /groups|lessons; видалення — лише
// reason=PARSING_ERROR з confirm=true, ревізія — в If-Match).

let sent: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("localStorage", { getItem: () => "session-secret", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(
        JSON.stringify({
          data: { changed: true, affectedEntityIds: [], resultReset: false },
          meta: { inputRevision: 8 },
        }),
        { status: 200 },
      );
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

const ifMatch = () => new Headers(sent[0].init.headers).get("If-Match");

describe("правки груп і занять", () => {
  it("patchGroup: PATCH /groups/{id} з назвою й ревізією", async () => {
    await api.patchGroup("g1", "2", 7);
    expect(sent[0].url).toBe("/api/v1/groups/g1");
    expect(sent[0].init.method).toBe("PATCH");
    expect(JSON.parse(sent[0].init.body as string)).toEqual({ name: "2" });
    expect(ifMatch()).toBe('"input-7"');
  });

  it("patchLesson: PATCH /lessons/{id} лише з переданими полями", async () => {
    await api.patchLesson("l1", { weeks: [1, 3], startTime: "10:00" }, 7);
    expect(sent[0].url).toBe("/api/v1/lessons/l1");
    expect(sent[0].init.method).toBe("PATCH");
    expect(JSON.parse(sent[0].init.body as string)).toEqual({ weeks: [1, 3], startTime: "10:00" });
    expect(ifMatch()).toBe('"input-7"');
  });

  it("deleteGroup: DELETE з reason=PARSING_ERROR і confirm=true", async () => {
    await api.deleteGroup("g1", 7);
    expect(sent[0].url).toBe("/api/v1/groups/g1?reason=PARSING_ERROR&confirm=true");
    expect(sent[0].init.method).toBe("DELETE");
    expect(sent[0].init.body).toBeUndefined();
    expect(ifMatch()).toBe('"input-7"');
  });

  it("deleteLesson: DELETE з reason=PARSING_ERROR і confirm=true", async () => {
    await api.deleteLesson("l1", 7);
    expect(sent[0].url).toBe("/api/v1/lessons/l1?reason=PARSING_ERROR&confirm=true");
    expect(sent[0].init.method).toBe("DELETE");
    expect(ifMatch()).toBe('"input-7"');
  });
});
