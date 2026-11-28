import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// `POST /analysis` (api.md §7): тіло `{scope}`, редакція даних в `If-Match`, секрет сесії лише в заголовку.

let sent: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("localStorage", { getItem: () => "session-secret", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ data: null, meta: { inputRevision: 5 } }), { status: 200 });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("runAnalysis", () => {
  it("надсилає POST /api/v1/analysis із тілом {scope}, If-Match і X-Session-ID", async () => {
    await api.runAnalysis("FULL", 5);
    expect(sent).toHaveLength(1);
    expect(sent[0].url.endsWith("/api/v1/analysis")).toBe(true);
    expect(sent[0].url).not.toContain("session-secret");
    expect(sent[0].init.method).toBe("POST");
    expect(JSON.parse(sent[0].init.body as string)).toEqual({ scope: "FULL" });
    const headers = new Headers(sent[0].init.headers);
    expect(headers.get("If-Match")).toBe('"input-5"');
    expect(headers.get("X-Session-ID")).toBe("session-secret");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("передає scope VERIFIED_SUBSET без змін", async () => {
    await api.runAnalysis("VERIFIED_SUBSET", 9);
    expect(JSON.parse(sent[0].init.body as string)).toEqual({ scope: "VERIFIED_SUBSET" });
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBe('"input-9"');
  });
});
