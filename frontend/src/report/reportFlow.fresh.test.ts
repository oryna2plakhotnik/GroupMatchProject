import { describe, expect, it, vi } from "vitest";
import { compatible, INPUT_REVISION } from "../dev/fixtures/analysis";
import { freshFromRefetch, noteForResult, saveReport } from "./reportFlow";

// Рев'ю #208, п. 1 і 3. TanStack Query: `refetch()` при збої мережі чи 5xx не кидає помилку, а повертає
// `{ isError: true, data: <попередні дані> }`. Звіт має будуватися лише зі свіжого результату (`api.md` §12),
// тож відповідь із помилкою не можна приймати за свіжу. Повідомлення про збереження стосується лише того результату,
// для якого його показано.

const ok = { data: { data: compatible }, isError: false };

describe("freshFromRefetch", () => {
  it("успішна відповідь — результат із `data.data`", () => {
    expect(freshFromRefetch(ok)).toBe(compatible);
  });

  it("успішна відповідь без даних — null", () => {
    expect(freshFromRefetch({ data: undefined, isError: false })).toBeNull();
  });

  it("відповідь із помилкою кидає виняток, навіть якщо в ній лишилися попередні (кешовані) дані", () => {
    expect(() => freshFromRefetch({ data: { data: compatible }, isError: true })).toThrow(/GET \/analysis/);
  });
});

describe("saveReport: збій повторного GET /analysis із кешованими даними", () => {
  it("не будує й не завантажує звіт з кешу, а повідомляє про помилку", async () => {
    expect(typeof freshFromRefetch).toBe("function");
    const buildHtml = vi.fn(async () => "<html/>");
    const download = vi.fn();
    const note = await saveReport({
      shown: compatible,
      revision: INPUT_REVISION,
      week: 1,
      refetch: async () => freshFromRefetch({ data: { data: compatible }, isError: true }),
      buildHtml,
      download,
      now: () => new Date(2026, 11, 3),
    });
    expect(note).toEqual({ tone: "err", text: "Не вдалося сформувати звіт. Спробуйте ще раз." });
    expect(buildHtml).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });
});

describe("noteForResult", () => {
  const stored = { note: { tone: "ok" as const, text: "Звіт збережено." }, calculatedAt: "2026-12-03T10:00:00.000Z" };

  it("показує повідомлення, поки результат той самий (той самий calculatedAt)", () => {
    expect(noteForResult(stored, "2026-12-03T10:00:00.000Z")).toBe(stored.note);
  });

  it("ховає повідомлення, коли результат оновився (інший calculatedAt)", () => {
    expect(noteForResult(stored, "2026-12-03T11:00:00.000Z")).toBeNull();
    expect(noteForResult(stored, null)).toBeNull();
  });

  it("без збереженого повідомлення — null", () => {
    expect(noteForResult(null, "2026-12-03T10:00:00.000Z")).toBeNull();
  });
});
