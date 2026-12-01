import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// 2.5: PATCH /session змінює лише weekCount; ревізія — в If-Match (api.md §2).
let sent: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("localStorage", { getItem: () => "session-secret", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ data: {}, meta: { inputRevision: 4 } }), { status: 200 });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("patchSession", () => {
  it("PATCH /session з тілом {weekCount} і ревізією в If-Match", async () => {
    await api.patchSession(10, 3);
    expect(sent[0].url).toBe("/api/v1/session");
    expect(sent[0].init.method).toBe("PATCH");
    expect(JSON.parse(sent[0].init.body as string)).toEqual({ weekCount: 10 });
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBe('"input-3"');
  });
});
