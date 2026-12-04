import { describe, expect, it } from "vitest";
import type { FileDTO, FileUploadItem } from "../api";
import { uploadResultLines } from "./uploadResults";

// Рядки «Результату завантаження» на /add (Епік 4 §6.5, §11; рев'ю PR #152, зауваження 3 і 5). Підписи фіксуються в
// момент відповіді; текст повтору — з сервера (`warning.message`); дві нумерації не змішуються.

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

describe("uploadResultLines", () => {
  it("створений файл: порядок у запиті, вибрана назва й підпис сервера", () => {
    const lines = uploadResultLines(["c1"], ["весна.xlsx"], [created("c1", file("f1", "Розклад 1.xlsx", "PROCESSED"))], [], {});
    expect(lines).toEqual([
      { key: "c1", text: "Файл 1 із вашого завантаження (весна.xlsx): додано як «Розклад 1.xlsx» — опрацьовано." },
    ]);
  });

  it("повтор наявного FAILED-файлу: текст сервера, який «Розклад N» і де його замінити", () => {
    const failed = file("f3", "Розклад 3.xlsx", "FAILED");
    const [line] = uploadResultLines(["c1"], ["копія.xlsx"], [present("c1", "f3")], [failed], {});
    expect(line.text).toContain("Файл 1 із вашого завантаження (копія.xlsx): Цей файл уже додано.");
    expect(line.text).toContain("«Розклад 3.xlsx»");
    expect(line.text).toContain("кнопкою «Замінити»");
  });

  it("повтор наявного опрацьованого файлу — без підказки про заміну", () => {
    const ok = file("f2", "Розклад 2.xlsx", "PROCESSED");
    const [line] = uploadResultLines(["c1"], ["a.xlsx"], [present("c1", "f2")], [ok], { f2: "перший.xlsx" });
    expect(line.text).toContain("«Розклад 2 (перший.xlsx)»");
    expect(line.text).not.toContain("кнопкою «Замінити»");
  });

  it("два однакові файли в одному запиті: другий указує на щойно створений, зокрема FAILED", () => {
    const fresh = file("f4", "Розклад 4.xlsx", "FAILED");
    const lines = uploadResultLines(
      ["c1", "c2"],
      ["a.xlsx", "a-копія.xlsx"],
      [created("c1", fresh), present("c2", "f4")],
      [],
      { f4: "a.xlsx" },
    );
    expect(lines[1].text).toContain("Файл 2 із вашого завантаження (a-копія.xlsx): Цей файл уже додано.");
    expect(lines[1].text).toContain("«Розклад 4 (a.xlsx)»");
    expect(lines[1].text).toContain("кнопкою «Замінити»");
  });

  it("файл без результату від сервера не зникає мовчки", () => {
    const lines = uploadResultLines(["c1", "c2"], ["a.xlsx", "b.xlsx"], [created("c1", file("f1", "Розклад 1.xlsx", "PROCESSED"))], [], {});
    expect(lines).toHaveLength(2);
    expect(lines[1].key).toBe("c2");
    expect(lines[1].text).toContain("Файл 2 із вашого завантаження (b.xlsx)");
    expect(lines[1].text).toContain("невідомий");
  });
});
