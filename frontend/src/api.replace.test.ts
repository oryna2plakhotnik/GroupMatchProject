import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// 8.4: заміна файлу з підтвердженням втрати правок і запит наслідків (api.md §5, §6).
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

const chosen = () => new File(["вміст"], "Іваненко ФІ-3.xlsx");
const sentForm = () => sent[0].init.body as FormData;

describe("replaceFile: acceptDependentChangesLoss", () => {
  it("за замовчуванням false (підтвердження не дано)", async () => {
    await api.replaceFile("f1", chosen(), 2, 5);
    expect(sentForm().get("acceptDependentChangesLoss")).toBe("false");
  });

  it("з підтвердженням шле true, ім'я файлу нейтральне, expectedGeneration і If-Match збережено", async () => {
    await api.replaceFile("f1", chosen(), 3, 5, true);
    expect(sentForm().get("acceptDependentChangesLoss")).toBe("true");
    expect((sentForm().get("file") as File).name).toBe("upload");
    expect(sentForm().get("expectedGeneration")).toBe("3");
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBe('"input-5"');
    expect(sent[0].url).toBe("/api/v1/files/f1");
    expect(sent[0].init.method).toBe("PUT");
  });
});

describe("getReplacementImpact", () => {
  it("GET /files/{id}/replacement-impact без If-Match", async () => {
    await api.getReplacementImpact("f1");
    expect(sent[0].url).toBe("/api/v1/files/f1/replacement-impact");
    expect(sent[0].init.method ?? "GET").toBe("GET");
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBeNull();
  });
});
