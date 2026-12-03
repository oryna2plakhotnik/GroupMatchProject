import { describe, expect, it, vi } from "vitest";
import { compatible, INPUT_REVISION } from "../dev/fixtures/analysis";
import { freshFromRefetch, noteForResult, revealScrollBehavior, saveReport, shouldRevealNote } from "./reportFlow";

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
  // Рев'ю #208, п. 1: «Результат оновився» з'являється саме тоді, коли `refetch` приніс інший `calculatedAt`, тож
  // прив'язувати його до результату не можна (він зник би одразу). До результату прив'язано лише успіх.
  it("попередження й помилка лишаються видимими, коли calculatedAt змінився (їх скидають rerun/checkState/закриття)", () => {
    const warn = { note: { tone: "warn" as const, text: "Результат оновився" }, calculatedAt: "2026-12-03T10:00:00.000Z" };
    const err = { note: { tone: "err" as const, text: "Не вдалося" }, calculatedAt: "2026-12-03T10:00:00.000Z" };
    expect(noteForResult(warn, "2026-12-03T11:00:00.000Z")).toBe(warn.note);
    expect(noteForResult(err, "2026-12-03T11:00:00.000Z")).toBe(err.note);
    expect(noteForResult(err, null)).toBe(err.note);
  });
});

describe("shouldRevealNote", () => {
  it("попередження й помилку треба показати (прокрутити вгору): файлу немає, а банер може бути поза екраном", () => {
    expect(shouldRevealNote({ tone: "warn", text: "x" })).toBe(true);
    expect(shouldRevealNote({ tone: "err", text: "x" })).toBe(true);
  });

  it("успіх і відсутність повідомлення не прокручують сторінку", () => {
    expect(shouldRevealNote({ tone: "ok", text: "x" })).toBe(false);
    expect(shouldRevealNote(null)).toBe(false);
  });
});

describe("revealScrollBehavior", () => {
  // Рев'ю #208: плавна прокрутка ігнорує `prefers-reduced-motion`; для таких користувачів прокрутка миттєва.
  it("за prefers-reduced-motion — миттєва прокрутка", () => {
    expect(revealScrollBehavior(true)).toBe("auto");
  });

  it("інакше — плавна", () => {
    expect(revealScrollBehavior(false)).toBe("smooth");
  });
});
