import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// `GET /analysis` (api.md §7): запит без тіла, із секретом сесії в заголовку, ніколи в URL.
// `POST /analysis` свідомо відсутній: його додає задача #93 після появи типів у `shared/`.

let sent: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("localStorage", { getItem: () => "session-secret", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ data: null, meta: { inputRevision: 3 } }), { status: 200 });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("getAnalysis", () => {
  it("надсилає GET /api/v1/analysis із X-Session-ID, без тіла й секрету в URL", async () => {
    const res = await api.getAnalysis();
    expect(sent).toHaveLength(1);
    expect(sent[0].url.endsWith("/api/v1/analysis")).toBe(true);
    expect(sent[0].url).not.toContain("session-secret");
    expect(sent[0].init.method).toBe("GET");
    expect(sent[0].init.body).toBeUndefined();
    expect(new Headers(sent[0].init.headers).get("X-Session-ID")).toBe("session-secret");
    expect(res.data).toBeNull();
    expect(res.meta.inputRevision).toBe(3);
  });

  it("не надсилає If-Match: читання не залежить від редакції", async () => {
    await api.getAnalysis();
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBeNull();
  });

  it("клієнт не має runAnalysis (це #93)", () => {
    expect("runAnalysis" in api).toBe(false);
  });
});
