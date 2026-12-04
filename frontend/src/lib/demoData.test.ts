import { describe, expect, it, vi } from "vitest";
import { DEMO_FILES, DEMO_SEMESTER, startDemo, type DemoDeps } from "./demoData";

// Демо-дані (епік 7, 7.3): нова сесія й завантаження демо-файлів звичайним API. Бізнес-логіки немає.
function makeDeps(overrides: Partial<DemoDeps> = {}) {
  const calls: string[] = [];
  const deps: DemoDeps = {
    fetchFile: vi.fn(async (url: string) => {
      calls.push(`fetch ${url}`);
      return new File([new Uint8Array([1, 2, 3])], url.split("/").pop() ?? "f");
    }),
    createSession: vi.fn(async (semester) => {
      calls.push(`createSession ${semester}`);
      return { data: { sessionId: "SECRET-ID", period: {} }, meta: { inputRevision: 0, expiresAt: "" } } as never;
    }),
    storeSession: vi.fn((id: string) => {
      calls.push(`store ${id}`);
    }),
    uploadInp: vi.fn(async (_file, revision) => {
      calls.push(`uploadInp rev=${revision}`);
      return { data: { items: [], inputChanged: true }, meta: { inputRevision: 1, expiresAt: "" } } as never;
    }),
    uploadSchedules: vi.fn(async (files, revision) => {
      calls.push(`uploadSchedules n=${files.length} rev=${revision}`);
      return { response: { data: { items: [], inputChanged: true }, meta: { inputRevision: 2, expiresAt: "" } }, clientFileIds: ["x"] } as never;
    }),
    ...overrides,
  };
  return { deps, calls };
}

describe("startDemo", () => {
  it("створює нову сесію для семестру демо-файлів і завантажує ІНП, а потім розклади з актуальною ревізією", async () => {
    const { deps, calls } = makeDeps();
    await startDemo(deps);
    expect(DEMO_SEMESTER).toBe("AUTUMN");
    expect(calls.filter((c) => !c.startsWith("fetch"))).toEqual([
      "createSession AUTUMN",
      "store SECRET-ID",
      "uploadInp rev=0",
      "uploadSchedules n=3 rev=1",
    ]);
  });

  it("спершу отримує всі файли й лише потім створює сесію: недоступний файл не залишає порожньої сесії", async () => {
    const { deps, calls } = makeDeps({
      fetchFile: vi.fn(async () => {
        throw new Error("Не вдалося завантажити демо-файл.");
      }),
    });
    await expect(startDemo(deps)).rejects.toThrow("демо-файл");
    expect(calls).toEqual([]);
    expect(deps.createSession).not.toHaveBeenCalled();
  });

  it("бере файли зі статичної теки /demo/", async () => {
    const { deps, calls } = makeDeps();
    await startDemo(deps);
    expect(DEMO_FILES.inp.startsWith("/demo/")).toBe(true);
    expect(DEMO_FILES.schedules).toHaveLength(3);
    expect(DEMO_FILES.schedules.every((url) => url.startsWith("/demo/"))).toBe(true);
    expect(calls).toContain(`fetch ${DEMO_FILES.inp}`);
    for (const url of DEMO_FILES.schedules) expect(calls).toContain(`fetch ${url}`);
  });

  it("не передає секрет сесії нікуди, крім сховища сесії (не в URL, не в аргументах завантаження)", async () => {
    const { deps } = makeDeps();
    await startDemo(deps);
    const serialized = JSON.stringify([
      (deps.fetchFile as ReturnType<typeof vi.fn>).mock.calls,
      (deps.uploadInp as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1]),
    ]);
    expect(serialized).not.toContain("SECRET-ID");
  });

  it("передає розклади в порядку DEMO_FILES: нормативні, професійно-орієнтовані, вільного вибору", async () => {
    const { deps } = makeDeps();
    await startDemo(deps);
    const files = (deps.uploadSchedules as ReturnType<typeof vi.fn>).mock.calls[0][0] as File[];
    expect(files.map((f) => f.name)).toEqual(DEMO_FILES.schedules.map((url) => url.split("/").pop()));
  });

  it("недоступний другий розклад: сесію не створено, завантаження не починалося", async () => {
    const { deps } = makeDeps();
    deps.fetchFile = vi.fn(async (url: string) => {
      if (url === DEMO_FILES.schedules[1]) throw new Error("Не вдалося завантажити демо-файл.");
      return new File([new Uint8Array([1])], url.split("/").pop() ?? "f");
    });
    await expect(startDemo(deps)).rejects.toThrow("демо-файл");
    expect(deps.createSession).not.toHaveBeenCalled();
    expect(deps.uploadInp).not.toHaveBeenCalled();
    expect(deps.uploadSchedules).not.toHaveBeenCalled();
  });

  it("помилка завантаження розкладу піднімається нагору: успіх не імітується", async () => {
    const { deps } = makeDeps({
      uploadSchedules: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    await expect(startDemo(deps)).rejects.toThrow("boom");
  });
});
