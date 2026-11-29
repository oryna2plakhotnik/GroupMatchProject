import { build } from "vite";
import { describe, expect, it } from "vitest";

// Рев'ю PR #181 (P2): фікстури й dev-маршрут не потрапляють у production-збірку. Збірка виконується в пам'яті
// (`write: false`), тож тест не залишає файлів. Ознаки dev-модуля — тексти, які є лише в `dev/ResultPreviewPage.tsx`.
// Vite бере `import.meta.env.DEV` з `NODE_ENV`, а vitest виставляє `test`: на час збірки повертаємо `production`.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

describe("production-збірка", () => {
  it("не містить dev-сторінки результату й мок-фікстур", async () => {
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    let result: Awaited<ReturnType<typeof build>>;
    try {
      result = await build({ mode: "production", logLevel: "silent", build: { write: false } });
    } finally {
      env.NODE_ENV = previous;
    }
    const outputs = Array.isArray(result) ? result : [result];
    const chunks = outputs.flatMap((o) => ("output" in o ? o.output : []));
    const code = chunks.map((c) => (c.type === "chunk" ? c.code : "")).join("\n");
    expect(code.length).toBeGreaterThan(1000);
    for (const marker of ["Демонстраційні дані", "Сторінка існує лише в dev-збірці", "/dev/result-preview"]) {
      expect(code, `у бандлі знайдено «${marker}»`).not.toContain(marker);
    }
    expect(chunks.some((c) => /ResultPreviewPage/.test(c.fileName))).toBe(false);
  }, 120_000);
});
