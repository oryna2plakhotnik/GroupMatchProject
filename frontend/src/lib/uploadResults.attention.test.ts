import { describe, expect, it } from "vitest";
import type { FileDTO, FileUploadItem } from "../api";
import { linesNeedingAttention, uploadResultLines } from "./uploadResults";

// UX /add: блок «Результат завантаження» не дублює картки файлів. Рядок CREATED повністю є в картці (назва, статус);
// унікальні повідомлення (повтор, невідомий результат) лишаються (Епік 4 §6.5).

const file = (id: string, filename: string, status: FileDTO["status"]): FileDTO => ({
  id,
  filename,
  sourceType: "SCHEDULE",
  format: "XLSX",
  generation: 1,
  status,
  periodConfirmed: status !== "FAILED",
  warnings: [],
  error: null,
});
const created = (clientFileId: string, f: FileDTO): FileUploadItem => ({ clientFileId, outcome: "CREATED", file: f });
const present = (clientFileId: string, existingFileId: string): FileUploadItem => ({
  clientFileId,
  outcome: "ALREADY_PRESENT",
  existingFileId,
  warning: { code: "DUPLICATE_FILE", message: "Цей файл уже додано." },
});

describe("uploadResultLines: needsAttention", () => {
  it("створений файл не потребує уваги: він повністю відображений карткою", () => {
    const lines = uploadResultLines(["c1"], ["a.xlsx"], [created("c1", file("f1", "Розклад 1.xlsx", "PROCESSED"))], [], {});
    // Поле лише `true`: наявний uploadResults.test.ts порівнює рядки через toEqual({ key, text }).
    expect(lines.map((l) => Boolean(l.needsAttention))).toEqual([false]);
  });

  it("повтор потребує уваги, текст і підпис «Файл N» збережено", () => {
    const f1 = file("f1", "Розклад 1.xlsx", "PROCESSED");
    const lines = uploadResultLines(["c1"], ["a.xlsx"], [present("c1", "f1")], [f1], { f1: "a.xlsx" });
    expect(lines[0]?.needsAttention).toBe(true);
    expect(lines[0]?.text).toContain("Файл 1 із вашого завантаження (a.xlsx): Цей файл уже додано.");
  });

  it("повтор FAILED-файлу потребує уваги й зберігає підказку про заміну", () => {
    const f3 = file("f3", "Розклад 3.xlsx", "FAILED");
    const lines = uploadResultLines(["c1"], ["a.xlsx"], [present("c1", "f3")], [f3], {});
    expect(lines[0]?.needsAttention).toBe(true);
    expect(lines[0]?.text).toContain("кнопкою «Замінити»");
  });

  it("файл без результату від сервера потребує уваги", () => {
    const lines = uploadResultLines(["c1"], ["a.xlsx"], [], [], {});
    expect(lines[0]?.needsAttention).toBe(true);
    expect(lines[0]?.text).toContain("результат невідомий");
  });
});

describe("linesNeedingAttention", () => {
  const f = file("f1", "Розклад 1.xlsx", "PROCESSED");

  it("лише створені файли → порожньо, окремий блок не показується", () => {
    const lines = uploadResultLines(
      ["c1", "c2"],
      ["a.xlsx", "b.xlsx"],
      [created("c1", f), created("c2", { ...f, id: "f2" })],
      [],
      {},
    );
    expect(linesNeedingAttention(lines)).toEqual([]);
  });

  it("змішаний запит: лишаються тільки рядки, що потребують уваги, у порядку вибору", () => {
    const lines = uploadResultLines(
      ["c1", "c2", "c3"],
      ["a.xlsx", "b.xlsx", "c.xlsx"],
      [created("c1", f), present("c2", "f1"), created("c3", { ...f, id: "f3", filename: "Розклад 2.xlsx" })],
      [],
      {},
    );
    expect(linesNeedingAttention(lines).map((l) => l.key)).toEqual(["c2"]);
  });
});
