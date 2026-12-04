import { describe, expect, it, vi } from "vitest";
import { startDemo, type DemoDeps } from "./demoData";

// Рев'ю PR #184: FAILED по окремих файлах не є успіхом; після помилки в браузері не лишається порожньої сесії;
// SPA-відповідь `index.html` не приймається за демо-файл.
const meta = (rev: number) => ({ inputRevision: rev, expiresAt: "" });
const created = (status: string, message = "помилка розбору") => ({
  clientFileId: "c",
  outcome: "CREATED" as const,
  file: { id: "f", status, error: status === "FAILED" ? { code: "FILE_PARSE_FAILED", message, details: [] } : null },
});

function makeDeps(opts: { inp?: string; schedule?: string; previous?: string | null } = {}) {
  const store = { id: opts.previous ?? null };
  const deps: DemoDeps = {
    fetchFile: vi.fn(async (url: string) => new File([new Uint8Array([1])], url)),
    createSession: vi.fn(async () => ({ data: { sessionId: "NEW", period: {} }, meta: meta(0) }) as never),
    storeSession: vi.fn((id: string) => {
      store.id = id;
    }),
    currentSession: () => opts.previous ?? null,
    clearSession: vi.fn(() => {
      store.id = null;
    }),
    uploadInp: vi.fn(async () => ({ data: { items: [created(opts.inp ?? "PROCESSED")], inputChanged: true }, meta: meta(1) }) as never),
    uploadSchedules: vi.fn(
      async () =>
        ({ response: { data: { items: [created(opts.schedule ?? "PROCESSED")], inputChanged: true }, meta: meta(2) }, clientFileIds: ["c"] }) as never,
    ),
  };
  return { deps, store };
}

describe("startDemo: статуси файлів", () => {
  it("ІНП зі статусом FAILED — помилка з повідомленням сервера, розклад не завантажується", async () => {
    const { deps } = makeDeps({ inp: "FAILED" });
    await expect(startDemo(deps)).rejects.toThrow("помилка розбору");
    expect(deps.uploadSchedules).not.toHaveBeenCalled();
  });

  it("розклад зі статусом FAILED — помилка", async () => {
    const { deps } = makeDeps({ schedule: "FAILED" });
    await expect(startDemo(deps)).rejects.toThrow("помилка розбору");
  });

  it("PROCESSED_WITH_WARNINGS не є помилкою", async () => {
    const { deps } = makeDeps({ schedule: "PROCESSED_WITH_WARNINGS" });
    await expect(startDemo(deps)).resolves.toBeUndefined();
  });
});

describe("startDemo: сесія після невдачі", () => {
  it("за невдачі без попередньої сесії очищає щойно збережену", async () => {
    const { deps, store } = makeDeps({ inp: "FAILED" });
    await expect(startDemo(deps)).rejects.toThrow();
    expect(store.id).toBeNull();
  });

  it("за невдачі з попередньою сесією повертає її", async () => {
    const { deps, store } = makeDeps({ schedule: "FAILED", previous: "OLD" });
    await expect(startDemo(deps)).rejects.toThrow();
    expect(store.id).toBe("OLD");
  });

  it("за успіху нова сесія лишається", async () => {
    const { deps, store } = makeDeps({ previous: "OLD" });
    await startDemo(deps);
    expect(store.id).toBe("NEW");
  });
});

describe("fetchStatic: перевірка вмісту", () => {
  it("index.html із кодом 200 замість демо-файла відхиляється", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html" } })),
    );
    try {
      const { fetchStatic } = await import("./demoData");
      await expect(fetchStatic("/demo/demo_inp_autumn_2026_2027.pdf")).rejects.toThrow("демо-файл");
      await expect(fetchStatic("/demo/demo_schedule_normative.xlsx")).rejects.toThrow("демо-файл");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("відхиляє XLSX без сигнатури PK і приймає з нею", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html>", { status: 200 })));
    try {
      const { fetchStatic } = await import("./demoData");
      await expect(fetchStatic("/demo/demo_schedule_normative.xlsx")).rejects.toThrow("демо-файл");
      vi.stubGlobal("fetch", vi.fn(async () => new Response("PK\u0003\u0004rest", { status: 200 })));
      const file = await fetchStatic("/demo/demo_schedule_normative.xlsx");
      expect(file.name).toBe("demo_schedule_normative.xlsx");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("приймає файл із правильною сигнатурою", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("%PDF-1.4 body", { status: 200 })));
    try {
      const { fetchStatic } = await import("./demoData");
      const file = await fetchStatic("/demo/demo_inp_autumn_2026_2027.pdf");
      expect(file.name).toBe("demo_inp_autumn_2026_2027.pdf");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
